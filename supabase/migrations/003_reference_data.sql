-- Starting reference data. Administrators can change all of it in the app (except email domains).
insert into public.allowed_email_domains (domain) values ('sab.ac.lk');

insert into public.locations (name, kind) values
  ('Faculty of Computing','faculty'), ('Faculty of Management Studies','faculty'),
  ('Faculty of Applied Sciences','faculty'), ('Faculty of Agricultural Sciences','faculty'),
  ('Faculty of Geomatics','faculty'), ('Faculty of Social Sciences and Languages','faculty'),
  ('Faculty of Technology','faculty'), ('Faculty of Medicine','faculty'),
  ('University Library','facility'), ('University Cafeteria','facility'), ('Hostels','facility'),
  ('Sports Complex','facility'), ('Administration Buildings','facility'), ('University Grounds','facility'),
  ('Other','other');

insert into public.categories (name) values
  ('Electronics'), ('ID & bank cards'), ('Documents & books'), ('Keys'), ('Bags & wallets'),
  ('Clothing'), ('Jewellery & watches'), ('Stationery'), ('Sports equipment'), ('Other');
