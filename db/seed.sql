-- GearLoop seed data: 12 products and their rent/buy options.

INSERT INTO products (slug, name, activity, description) VALUES
  ('trailhead-2p-tent',   'Trailhead 2-Person Tent',          'camping', 'Freestanding 3-season tent that sets up in about five minutes. Packs down to the size of a water jug.'),
  ('basecamp-6p-tent',    'Basecamp 6-Person Cabin Tent',     'camping', 'Tall-walled family tent with a room divider and a rainfly that reaches the ground.'),
  ('ember-20-bag',        'Ember 20°F Sleeping Bag',          'camping', 'Synthetic-fill mummy bag rated to 20°F. Every returned bag is washed before it goes out again.'),
  ('loft-sleeping-pad',   'Loft Insulated Sleeping Pad',      'camping', 'Inflatable pad, 3 inches thick, that keeps cold ground from pulling heat out of you.'),
  ('two-burner-stove',    'Two-Burner Camp Stove',            'camping', 'Runs on standard propane canisters. Wind guards on three sides.'),
  ('ridge-camp-chair',    'Ridge Folding Camp Chair',         'camping', 'Steel-frame chair with a cup holder. Folds flat into its own carry bag.'),
  ('45qt-hard-cooler',    '45-Quart Hard Cooler',             'camping', 'Rotomolded cooler that holds ice for up to four days in the shade.'),
  ('switchback-55l-pack', 'Switchback 55L Backpacking Pack',  'hiking',  'Adjustable-torso pack for 2–4 night trips, with a removable lid that becomes a day bag.'),
  ('carbon-trek-poles',   'Carbon Trekking Poles (pair)',     'hiking',  'Three-section carbon poles with cork grips and lever locks.'),
  ('gravity-filter-4l',   'Gravity Water Filter 4L',          'hiking',  'Hang it from a branch and it filters four liters in about two minutes. Sold new only, for hygiene.'),
  ('handheld-gps',        'Handheld GPS Navigator',           'hiking',  'Preloaded topo maps and 20-hour battery life. Works without cell service.'),
  ('bear-canister',       'Bear-Resistant Food Canister',     'hiking',  'Required in many national parks. Rental only, since most people need one for a single trip.');

-- Options are matched to products by slug so this file doesn't depend on generated ids.
-- Columns: slug, kind, rental_days, condition, price_cents
INSERT INTO product_options (product_id, kind, rental_days, condition, price_cents)
SELECT p.id, v.kind, v.rental_days, v.condition, v.price_cents
FROM (VALUES
  ('trailhead-2p-tent',   'rent', 3,    NULL,       2400),
  ('trailhead-2p-tent',   'rent', 7,    NULL,       4200),
  ('trailhead-2p-tent',   'buy',  NULL, 'new',      22900),
  ('trailhead-2p-tent',   'buy',  NULL, 'like_new', 15900),

  ('basecamp-6p-tent',    'rent', 3,    NULL,       3500),
  ('basecamp-6p-tent',    'rent', 7,    NULL,       6000),
  ('basecamp-6p-tent',    'buy',  NULL, 'new',      38900),
  ('basecamp-6p-tent',    'buy',  NULL, 'good',     22900),

  ('ember-20-bag',        'rent', 3,    NULL,       1500),
  ('ember-20-bag',        'rent', 7,    NULL,       2600),
  ('ember-20-bag',        'buy',  NULL, 'new',      16900),
  ('ember-20-bag',        'buy',  NULL, 'like_new', 11500),

  ('loft-sleeping-pad',   'rent', 3,    NULL,       900),
  ('loft-sleeping-pad',   'rent', 7,    NULL,       1500),
  ('loft-sleeping-pad',   'buy',  NULL, 'new',      12900),
  ('loft-sleeping-pad',   'buy',  NULL, 'good',     7500),

  ('two-burner-stove',    'rent', 3,    NULL,       1200),
  ('two-burner-stove',    'rent', 7,    NULL,       2000),
  ('two-burner-stove',    'buy',  NULL, 'new',      14900),

  ('ridge-camp-chair',    'buy',  NULL, 'new',      5900),
  ('ridge-camp-chair',    'buy',  NULL, 'good',     3200),

  ('45qt-hard-cooler',    'rent', 3,    NULL,       1400),
  ('45qt-hard-cooler',    'rent', 7,    NULL,       2200),
  ('45qt-hard-cooler',    'buy',  NULL, 'new',      19900),
  ('45qt-hard-cooler',    'buy',  NULL, 'good',     12900),

  ('switchback-55l-pack', 'rent', 3,    NULL,       2000),
  ('switchback-55l-pack', 'rent', 7,    NULL,       3500),
  ('switchback-55l-pack', 'buy',  NULL, 'new',      24900),
  ('switchback-55l-pack', 'buy',  NULL, 'like_new', 16900),

  ('carbon-trek-poles',   'rent', 3,    NULL,       800),
  ('carbon-trek-poles',   'rent', 7,    NULL,       1200),
  ('carbon-trek-poles',   'buy',  NULL, 'new',      11900),
  ('carbon-trek-poles',   'buy',  NULL, 'good',     6900),

  ('gravity-filter-4l',   'buy',  NULL, 'new',      8900),

  ('handheld-gps',        'rent', 3,    NULL,       1800),
  ('handheld-gps',        'rent', 7,    NULL,       3000),
  ('handheld-gps',        'buy',  NULL, 'new',      29900),
  ('handheld-gps',        'buy',  NULL, 'like_new', 21900),

  ('bear-canister',       'rent', 3,    NULL,       600),
  ('bear-canister',       'rent', 7,    NULL,       1000)
) AS v(slug, kind, rental_days, condition, price_cents)
JOIN products p ON p.slug = v.slug
-- The JOIN doesn't keep the list order, so sort to give each product's options consecutive ids
-- (rent 3, rent 7, buy new, buy used).
ORDER BY p.id, v.kind DESC, v.rental_days, v.price_cents DESC;
