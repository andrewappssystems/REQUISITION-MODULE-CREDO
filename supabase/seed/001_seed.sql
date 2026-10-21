-- ============================================================
-- Seed data — run after migrations
-- ============================================================

-- ── Categories ───────────────────────────────────────────────
insert into categories (name, sort_order) values
  ('Maintenance',             1),
  ('Utilities',               2),
  ('Cleaning',                3),
  ('Security',                4),
  ('Plumbing',                5),
  ('Electrical',              6),
  ('Landscaping',             7),
  ('Appliances',              8),
  ('Carpentry',               9),
  ('Renovation',             10),
  ('Security Deposit Refund',11),
  ('Other',                  12);

-- ── Payment methods ──────────────────────────────────────────
insert into payment_methods (name, sort_order) values
  ('Mobile Money',  1),
  ('Bank Transfer', 2),
  ('Cash',          3),
  ('Cheque',        4);

-- ── App settings (priorities stored as JSON array) ───────────
insert into app_settings (key, value) values
  ('priorities', '["High","Medium","Low"]'),
  ('app_name',   '"Credo Requisition System"'),
  ('company',    '"Credo Management Limited"');

-- ── Sample estates (your real ones go in via the UI or a CSV import) ─
insert into estates (estate_code, name, location, property_type, active) values
  ('PROP-001','Bugolobi',              'Bugolobi, Kampala',          'Residential', true),
  ('PROP-002','Bukasa',                'Bukasa, Kampala',            'Residential', true),
  ('PROP-003','Bunga 1',               'Bunga, Kampala',             'Residential', true),
  ('PROP-004','Buwatte',               'Buwatte, Kampala',           'Residential', true),
  ('PROP-005','Gayaza Estate',         'Gayaza, Kampala',            'Residential', true),
  ('PROP-006','KIRINYA 1',             'Kirinya, Kampala',           'Residential', true),
  ('PROP-007','KIRINYA 2',             'Kirinya, Kampala',           'Residential', true),
  ('PROP-008','Kirinya Hormisdallen 3','Kirinya, Kampala',           'Residential', true),
  ('PROP-009','Kiwanga 1',             'Kiwanga, Kampala',           'Residential', true),
  ('PROP-010','Kiwanga 2',             'Kiwanga, Kampala',           'Residential', true),
  ('PROP-011','Kololo Heights',        'Kololo, Kampala',            'Residential', true),
  ('PROP-012','Kungu',                 'Kungu, Kampala',             'Residential', true),
  ('PROP-013','Mbalwa 1',              'Mbalwa, Kampala',            'Residential', true),
  ('PROP-014','Mbalwa 2',              'Mbalwa, Kampala',            'Residential', true),
  ('PROP-015','Mbalwa 3',              'Mbalwa, Kampala',            'Residential', true),
  ('PROP-016','Mbalwa 4',              'Mbalwa, Kampala',            'Residential', true),
  ('PROP-017','Mbalwa 5',              'Mbalwa, Kampala',            'Residential', true),
  ('PROP-018','Mengo Kisenyi',         'Mengo, Kampala',             'Residential', true),
  ('PROP-019','MUNYONYO 1',            'Munyonyo, Kampala',          'Residential', true),
  ('PROP-020','Munyonyo',              'Munyonyo, Kampala',          'Residential', true),
  ('PROP-021','Munyonyo Mulungu',      'Munyonyo, Kampala',          'Residential', true),
  ('PROP-022','Munyonyo Kaka Homes',   'Munyonyo, Kampala',          'Residential', true),
  ('PROP-023','Munyonyo Kakangoma',    'Munyonyo, Kampala',          'Residential', true),
  ('PROP-024','Muyenga',               'Muyenga, Kampala',           'Residential', true),
  ('PROP-025','Naalya',                'Naalya, Kampala',            'Residential', true),
  ('PROP-026','Naalya 2',              'Naalya, Kampala',            'Residential', true),
  ('PROP-027','Naguru Rise',           'Naguru, Kampala',            'Residential', true),
  ('PROP-028','Najjera',               'Najjera, Kampala',           'Residential', true),
  ('PROP-029','Nkumba 2 Estate',       'Nkumba, Entebbe',            'Residential', true),
  ('PROP-030','Nyanama 2',             'Nyanama, Kampala',           'Residential', true),
  ('PROP-031','Nyanama Block A',       'Nyanama, Kampala',           'Residential', true),
  ('PROP-032','Nyanama Block B',       'Nyanama, Kampala',           'Residential', true),
  ('PROP-033','Nyanama Block C',       'Nyanama, Kampala',           'Residential', true),
  ('PROP-034','Salaama Estate',        'Salaama, Kampala',           'Residential', true),
  ('PROP-035','Seguku',                'Seguku, Kampala',            'Residential', true),
  ('PROP-036','Siji Home Kiwatule',    'Kiwatule, Kampala',          'Residential', true),
  ('PROP-037','Kiira Roundabout',      'Kiira, Kampala',             'Residential', true),
  ('PROP-038','Don Courts Gardens',    'Kampala',                    'Residential', true),
  ('PROP-039','Gulu',                  'Gulu',                       'Residential', true),
  ('PROP-040','Pece Residence',        'Gulu',                       'Residential', true);
