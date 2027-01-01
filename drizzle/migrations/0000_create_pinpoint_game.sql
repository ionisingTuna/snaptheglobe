CREATE TABLE public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  country text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  image_url text NOT NULL,
  credit text NOT NULL,
  source_url text NOT NULL
);

CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'lobby',
  total_rounds integer NOT NULL DEFAULT 5,
  round_seconds integer NOT NULL DEFAULT 45,
  current_round integer NOT NULL DEFAULT 0,
  host_player_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  nickname text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, device_id)
);
CREATE INDEX players_device_id_idx ON public.players (device_id);

CREATE TABLE public.rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL,
  location_id uuid NOT NULL REFERENCES public.locations(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  revealed_at timestamptz,
  UNIQUE (room_id, round_number)
);
CREATE INDEX rounds_location_id_idx ON public.rounds (location_id);

CREATE TABLE public.guesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  distance_km double precision NOT NULL,
  is_winner boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (round_id, player_id)
);
CREATE INDEX guesses_player_id_idx ON public.guesses (player_id);

-- Game data is only reached through the app's server, which checks who is asking.
GRANT ALL ON public.locations, public.rooms, public.players, public.rounds, public.guesses TO service_role;

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guesses ENABLE ROW LEVEL SECURITY;

-- Doorbell: a data-free ping to everyone in a room so their screens refresh.
CREATE FUNCTION public.ring_room(p_room_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_room_id IS NULL THEN RETURN; END IF;
  PERFORM realtime.send('{}'::jsonb, 'changed', 'room:' || p_room_id::text, false);
EXCEPTION WHEN OTHERS THEN
  NULL; -- a failed ping must never block a game write; screens also refresh on a timer
END $$;
REVOKE EXECUTE ON FUNCTION public.ring_room(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.ring_on_room_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ring_room(NEW.id);
  RETURN NULL;
END $$;

CREATE FUNCTION public.ring_on_player_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.ring_room(OLD.room_id);
  ELSE
    PERFORM public.ring_room(NEW.room_id);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.ring_on_guess() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ring_room((SELECT r.room_id FROM public.rounds r WHERE r.id = NEW.round_id));
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.ring_on_room_change(), public.ring_on_player_change(), public.ring_on_guess() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER rooms_ring AFTER INSERT OR UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.ring_on_room_change();
CREATE TRIGGER players_ring AFTER INSERT OR UPDATE OR DELETE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.ring_on_player_change();
CREATE TRIGGER guesses_ring AFTER INSERT ON public.guesses
  FOR EACH ROW EXECUTE FUNCTION public.ring_on_guess();

-- Ends a round exactly once, even when several phones ask at the same moment.
CREATE FUNCTION public.reveal_round(p_round_id uuid, p_winner_player_ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_room uuid;
BEGIN
  UPDATE public.rounds SET revealed_at = now()
    WHERE id = p_round_id AND revealed_at IS NULL
    RETURNING room_id INTO v_room;
  IF v_room IS NULL THEN RETURN false; END IF;
  UPDATE public.guesses SET is_winner = true
    WHERE round_id = p_round_id AND player_id = ANY (p_winner_player_ids);
  UPDATE public.players SET score = score + 1
    WHERE room_id = v_room AND id = ANY (p_winner_player_ids);
  UPDATE public.rooms SET status = 'reveal' WHERE id = v_room;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.reveal_round(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reveal_round(uuid, uuid[]) TO service_role;

INSERT INTO public.locations (name, country, lat, lng, image_url, credit, source_url) VALUES
('Angkor Wat', 'Cambodia', 13.41250, 103.86667, '/__l5e/assets-v1/27c8b1fd-b374-4319-b570-03b86bfb80d1/place-01.jpg', 'Bjørn Christian Tørrissen, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Angkor_Wat.jpg'),
('Bagan', 'Myanmar', 21.17250, 94.86000, '/__l5e/assets-v1/dcef5bb1-a2c8-4a47-88c2-32590f5b6041/place-02.jpg', 'Corto Maltese 1999, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Bagan,_Burma.jpg'),
('Burj Khalifa', 'United Arab Emirates', 25.19720, 55.27420, '/__l5e/assets-v1/00204869-a0d1-4a24-bf79-8a3cab05e80d/place-03.jpg', 'imran shahabuddin, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Burj_Khalifa_(worlds_tallest_building)_and_the_Dubai_skyline_(25781049892).jpg'),
('Chefchaouen', 'Morocco', 35.17139, -5.26972, '/__l5e/assets-v1/c6240ddf-f1fa-4a49-af8e-eeaa1a2dce22/place-04.jpg', 'Badr Rachadi, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Chefchaouen-the-blue-city-of-morocco-with-palm-trees-and-the-mountain-view-in-the-backrgound.jpg'),
('Chichen Itza', 'Mexico', 20.68306, -88.56861, '/__l5e/assets-v1/4f5269c6-eeee-47a2-ab03-d1610a31519f/place-05.jpg', 'Daniel Schwen, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Chichen_Itza_3.jpg'),
('Christ the Redeemer', 'Brazil', -22.95194, -43.21056, '/__l5e/assets-v1/a9982b2e-f1e0-4536-b978-5adf921ecd1b/place-06.jpg', 'Arne Müseler, CC BY-SA 3.0 de, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Christ_the_Redeemer_-_Cristo_Redentor.jpg'),
('Cliffs of Moher', 'Ireland', 52.97175, -9.42633, '/__l5e/assets-v1/a4310b4d-43b5-49b0-9dde-60d21d6cb640/place-07.jpg', 'Bjørn Christian Tørrissen, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Cliffs-Of-Moher-OBriens-From-South.JPG'),
('Colosseum', 'Italy', 41.89030, 12.49220, '/__l5e/assets-v1/2597fbaf-cf94-4abc-958d-97744fe2221c/place-08.jpg', 'FeaturedPics, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Colosseo_2020.jpg'),
('Dubrovnik', 'Croatia', 42.64028, 18.10833, '/__l5e/assets-v1/b1d8a624-4fd5-4b6a-ae92-3d46644d4334/place-09.jpg', 'Zysko serhii, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:The_walls_of_the_fortress_and_View_of_the_old_city._panorama.jpg'),
('Eiffel Tower', 'France', 48.85822, 2.29450, '/__l5e/assets-v1/4bf8102b-9a5c-490c-b718-c7b88c5f7d32/place-10.jpg', 'Benh LIEU SONG, Public domain, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Tour_Eiffel_Wikimedia_Commons_(cropped).jpg'),
('Giant''s Causeway', 'Northern Ireland, UK', 55.24083, -6.51167, '/__l5e/assets-v1/4fb49777-c370-4a94-8eb2-07eb4ecc5ee6/place-11.jpg', 'code poet, CC BY-SA 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Causeway-code_poet-4.jpg'),
('Golden Gate Bridge', 'United States', 37.81972, -122.47861, '/__l5e/assets-v1/6ce753c4-cbba-416b-836d-0f1defe4e081/place-12.jpg', 'Frank Schulenburg, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Golden_Gate_Bridge_as_seen_from_Battery_East.jpg'),
('Great Pyramid of Giza', 'Egypt', 29.97917, 31.13417, '/__l5e/assets-v1/504c82a7-0001-417f-ad3c-fa12e541f073/place-13.jpg', 'Douwe C. van der Zee, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Great_Pyramid_of_Giza_-_Pyramid_of_Khufu.jpg'),
('Hagia Sophia', 'Turkey', 41.00833, 28.98000, '/__l5e/assets-v1/f6271ef8-2459-482c-9ad4-7ca88ec84e3f/place-14.jpg', 'Adli Wahid, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Hagia_Sophia_(228968325).jpeg'),
('Hallgrímskirkja', 'Iceland', 64.14170, -21.92660, '/__l5e/assets-v1/1f79420e-1302-4047-bd5d-13579740088b/place-15.jpg', 'Steinninn, CC BY 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Hallgrimskirkja_mai_2026.jpg'),
('Hạ Long Bay', 'Vietnam', 20.90000, 107.20000, '/__l5e/assets-v1/fa28d546-d262-4389-97eb-1dbb67926f4f/place-16.jpg', 'Taewangkorea, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Ha_Long_Bay_in_2019.jpg'),
('Kinkaku-ji', 'Japan', 35.03950, 135.72850, '/__l5e/assets-v1/b678bd0d-81d3-4624-8a5e-a9e3e711fa65/place-17.jpg', 'Nacaru, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Golden_Pavilion_Kinkaku-ji_water_mirror_2024.jpg'),
('Lake Bled', 'Slovenia', 46.36444, 14.09472, '/__l5e/assets-v1/c1ad44e3-bf2c-42e9-aa7d-058ba33e61e8/place-18.jpg', 'Canadianhockey91, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Lake_Bled_from_the_Mountain.jpg'),
('Machu Picchu', 'Peru', -13.16333, -72.54556, '/__l5e/assets-v1/aaf30b67-bc2d-4312-ba49-f0c05add40a1/place-19.jpg', 'Draceane, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Machu_Picchu,_2023_(012).jpg'),
('Marina Bay Sands', 'Singapore', 1.28250, 103.86000, '/__l5e/assets-v1/12789d4a-bb5f-46a4-b0e3-dc1cdf592b4c/place-20.jpg', 'Supanut Arunoprayote, CC BY 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Marina_Bay_Sands_(I).jpg'),
('Matterhorn', 'Switzerland / Italy', 45.97639, 7.65861, '/__l5e/assets-v1/1b312274-8b59-4d98-97f2-acf37656c39d/place-21.jpg', 'chil / Zacharie Grossen, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Matterhorn_from_Domh%C3%BCtte_-_2.jpg'),
('Meteora', 'Greece', 39.71417, 21.63111, '/__l5e/assets-v1/53a216bd-4f11-4699-9d8d-2d5ba6df1d12/place-22.jpg', 'Stathis floros, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Meteora%27s_monastery_2.jpg'),
('Milford Sound', 'New Zealand', -44.64806, 167.90556, '/__l5e/assets-v1/83eff9c8-089f-4847-81da-dcccb941949f/place-23.jpg', 'Maros M r a z (Maros), CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Milford_Sound_(New_Zealand).JPG'),
('Mont-Saint-Michel', 'France', 48.63600, -1.51100, '/__l5e/assets-v1/88e15171-d685-4086-a1ee-1f2e8f6ec032/place-24.jpg', 'Amaustan, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Mont-Saint-Michel_vu_du_ciel.jpg'),
('Moraine Lake', 'Canada', 51.32250, -116.18556, '/__l5e/assets-v1/4e699dc8-a795-4cb3-bd04-38dc674ce700/place-25.jpg', 'Gorgo, Public domain, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Moraine_Lake_17092005.jpg'),
('Mount Fuji', 'Japan', 35.36083, 138.72750, '/__l5e/assets-v1/45c900ea-58cd-4631-99ee-d1258a6299f8/place-26.jpg', 'Suicasmo, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg'),
('Neuschwanstein Castle', 'Germany', 47.55750, 10.74944, '/__l5e/assets-v1/0d6964d1-8d31-49ea-98a6-860be5032b31/place-27.jpg', 'AuHaidhausen, CC BY 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Schloss_Neuschwanstein_(45_mm).jpg'),
('Potala Palace', 'Tibet, China', 29.65778, 91.11694, '/__l5e/assets-v1/1ea69328-1526-4e6c-aa06-79aa9e128648/place-28.jpg', 'Ondřej Žváček, CC BY 2.5, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Potala.jpg'),
('Sagrada Família', 'Spain', 41.40369, 2.17433, '/__l5e/assets-v1/ab896c0e-9c28-47a9-924e-83f5520bcf14/place-29.jpg', 'ProtoplasmaKid, CC BY 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg'),
('Saint Basil''s Cathedral', 'Russia', 55.75250, 37.62306, '/__l5e/assets-v1/829df5a9-e8bd-4778-b105-a0c7fd00ef96/place-30.jpg', 'Tsy1980, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Saint_Basil%27s_Cathedral_in_Moscow.jpg'),
('Sydney Opera House', 'Australia', -33.85681, 151.21514, '/__l5e/assets-v1/ac912f15-9e83-4c38-867c-ba987810e161/place-31.jpg', 'Matthew Field, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sydney_opera_house_side_view.jpg'),
('Table Mountain', 'South Africa', -33.96218, 18.40988, '/__l5e/assets-v1/da8c1123-978f-46fb-a722-f86a539a3117/place-32.jpg', 'Danie van der Merwe, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Table_Mountain_DanieVDM.jpg'),
('Taj Mahal', 'India', 27.17500, 78.04190, '/__l5e/assets-v1/82ad9b7c-fe68-4985-9df7-8b44adda2a31/place-33.jpg', 'Yann; edited by Jim Carter, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Taj_Mahal_(Edited).jpeg'),
('Uluru', 'Australia', -25.34500, 131.03611, '/__l5e/assets-v1/27a73604-7945-48fd-857c-13fda9823f5e/place-34.jpg', 'Ek2030372672, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:ULURU.jpg'),
('Victoria Falls', 'Zambia / Zimbabwe', -17.92444, 25.85667, '/__l5e/assets-v1/6d09dab0-de50-47c5-ba2d-6442fcb35203/place-35.jpg', 'Diego Delso, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Cataratas_Victoria,_Zambia-Zimbabue,_2018-07-27,_DD_04.jpg'),
('Acropolis of Athens', 'Greece', 37.97167, 23.72611, '/__l5e/assets-v1/86811a0a-9075-43bd-a872-006be12099df/place-36.jpg', 'Giles Laurent, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:1029_Acropolis_of_Athens_in_Greece_at_night_Photo_by_Giles_Laurent.jpg'),
('Alhambra', 'Spain', 37.17750, -3.59000, '/__l5e/assets-v1/79b6a7b4-7720-4ae4-b058-2ed342e667d2/place-37.jpg', 'Diego Delso, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Granada_-_View_from_Mirador_de_San_Nicol%C3%A1s_-_02.jpg'),
('Antelope Canyon', 'United States', 36.86196, -111.37434, '/__l5e/assets-v1/15400695-4482-4956-806e-4dae20b91fd9/place-38.jpg', 'Lucas Löffler, Public domain, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:USA_Antelope-Canyon.jpg'),
('Borobudur', 'Indonesia', -7.60800, 110.20400, '/__l5e/assets-v1/18f5c908-3808-4e65-ad62-87863bd55106/place-39.jpg', 'Heri nugroho, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Pradaksina.jpg'),
('Brandenburg Gate', 'Germany', 52.51630, 13.37770, '/__l5e/assets-v1/acf046e8-f7b1-4e58-b41a-623bd8d3e349/place-40.jpg', 'Thomas Wolf, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Brandenburger_Tor_abends.jpg'),
('Charles Bridge', 'Czechia', 50.08639, 14.41194, '/__l5e/assets-v1/d8a69c63-42bc-407a-94c9-c2bfe19a4bee/place-41.jpg', 'A.Savin, FAL, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Prague_07-2016_view_from_Lesser_Town_Tower_of_Charles_Bridge_img3.jpg'),
('Church of Saint George, Lalibela', 'Ethiopia', 12.03174, 39.04113, '/__l5e/assets-v1/502430b0-084c-4233-832c-f58538fa6a5e/place-42.jpg', 'Sailko, CC BY 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Lalibela,_san_giorgio,_esterno_24.jpg'),
('Château Frontenac', 'Canada', 46.81194, -71.20500, '/__l5e/assets-v1/8e1361a9-7e6f-42cd-99dd-a2be80c5d011/place-43.jpg', 'Bernard Gagnon, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Ch%C3%A2teau_Frontenac_02.jpg'),
('Cinque Terre', 'Italy', 44.11944, 9.71667, '/__l5e/assets-v1/ce2b39a9-4e67-4747-88d1-3fa2eff5a77c/place-44.jpg', 'Bruno Rijsman, CC BY-SA 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Cinque_Terre_(Italy,_October_2020)_-_24_(50543603956).jpg'),
('Forbidden City', 'China', 39.91583, 116.39083, '/__l5e/assets-v1/a292dfc0-692d-40d8-b3a2-9ab84fabe318/place-45.jpg', 'Pixelflake, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:The_Forbidden_City_-_View_from_Coal_Hill.jpg'),
('Fushimi Inari-taisha', 'Japan', 34.96722, 135.77278, '/__l5e/assets-v1/567a70ed-93a2-4e63-b88d-bd269b97ead7/place-46.jpg', 'Basile Morin, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Torii_path_with_lantern_at_Fushimi_Inari_Taisha_Shrine,_Kyoto,_Japan.jpg'),
('Gardens by the Bay', 'Singapore', 1.28472, 103.86500, '/__l5e/assets-v1/81a4783e-bd58-4bc6-8e13-77c9568726c6/place-47.jpg', 'Shiny Things., CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Supertree_Grove,_Gardens_by_the_Bay,_Singapore_-_20120712-02.jpg'),
('Great Sphinx of Giza', 'Egypt', 29.97526, 31.13758, '/__l5e/assets-v1/43b85e3d-024c-42f1-86da-adcb4fc20733/place-48.jpg', 'Hesham Ebaid, CC0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sphinx_with_the_third_pyramid.jpg'),
('Hollywood Sign', 'United States', 34.13406, -118.32159, '/__l5e/assets-v1/d573ed2c-e505-408c-807c-27178ed7e789/place-49.jpg', 'Gnaphron, CC BY-SA 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Hollywood_sign_(8485145044).jpg'),
('Iguazu Falls', 'Argentina / Brazil', -25.68667, -54.44472, '/__l5e/assets-v1/4230d93d-391c-460c-a5bb-7fe45ad9f98d/place-50.jpg', 'Dongmin03, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Iguazu_Falls_aerial_view_December_25_2026.jpg'),
('Lake Louise', 'Canada', 51.41167, -116.22806, '/__l5e/assets-v1/ba6b1392-9bf8-404f-8443-6eadf31e20fd/place-51.jpg', 'Chensiyuan, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:1_lake_louise_pano_2019.jpg'),
('Leaning Tower of Pisa', 'Italy', 43.72306, 10.39639, '/__l5e/assets-v1/44de5120-d7b0-4678-b475-dbbb3f5b29f5/place-52.jpg', 'Arne Müseler, CC BY-SA 3.0 de, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Italy_-_Pisa_-_Leaning_Tower.jpg'),
('Monument Valley', 'United States', 36.98333, -110.10000, '/__l5e/assets-v1/682baf89-2086-4890-86f3-f6a7e11103ac/place-53.jpg', 'Domenico Convertini, CC BY-SA 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Monument_Valley,_Utah,_USA_(23611451292).jpg'),
('Paro Taktsang (Tiger''s Nest)', 'Bhutan', 27.49191, 89.36349, '/__l5e/assets-v1/b47aa63c-420d-40e0-a892-ffbf94aead4c/place-54.jpg', 'Nina R / UnpetitproleX, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Paro_Taktsang,_Bhutan_(edited).jpg'),
('Perito Moreno Glacier', 'Argentina', -50.50000, -73.13333, '/__l5e/assets-v1/f29b93a2-b22a-4dc0-bcb8-1ba679066179/place-55.jpg', 'Fernando, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Perito_Moreno_Glacier_2023.jpg'),
('Plitvice Lakes National Park', 'Croatia', 44.88056, 15.61611, '/__l5e/assets-v1/acff3a2c-d42a-432d-a47b-f7b5ba1e64b4/place-56.jpg', 'Zysko serhii, CC BY-SA 4.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:View_in_Plitvice_Lakes_National_Park.jpg'),
('Registan', 'Uzbekistan', 39.65472, 66.97556, '/__l5e/assets-v1/d793c524-9661-4f47-8fd8-a9fe19af7bdc/place-57.jpg', 'Gustavo Jeronimo, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:RegistanSquare_Samarkand.jpg'),
('Sigiriya', 'Sri Lanka', 7.95694, 80.75972, '/__l5e/assets-v1/0594a1ed-4ae2-4cfe-8eb1-7b2a96dda79c/place-58.jpg', 'Wrobell, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Sigiriya_(141688197).jpeg'),
('Statue of Liberty', 'United States', 40.68917, -74.04444, '/__l5e/assets-v1/c3390590-9d7a-4630-b03d-cd143f8becbc/place-59.jpg', 'AskALotl, CC0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Front_view_of_Statue_of_Liberty_(cropped).jpg'),
('Stonehenge', 'England, UK', 51.17889, -1.82611, '/__l5e/assets-v1/1116e270-6057-4cf3-b568-518f203572b1/place-60.jpg', 'garethwiscombe, CC BY 2.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Stonehenge2007_07_30.jpg'),
('Tower Bridge', 'England, UK', 51.50560, -0.07530, '/__l5e/assets-v1/406bfc6b-06ea-4c8e-bfc5-66b77ac79a51/place-61.jpg', 'Fuzzypiggy, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Tower_Bridge_at_Dawn.jpg'),
('Wadi Rum', 'Jordan', 29.59306, 35.42000, '/__l5e/assets-v1/b13ee11e-f094-46a8-a30f-b7a170e1444b/place-62.jpg', 'Daniel Case, CC BY-SA 3.0, via Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Mountain_in_Wadi_Rum,_Jordan.jpg');
