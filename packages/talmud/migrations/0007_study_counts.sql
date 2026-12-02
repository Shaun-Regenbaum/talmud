CREATE TABLE study_counts (
  day TEXT NOT NULL,
  app TEXT NOT NULL,
  layout TEXT NOT NULL,
  previous TEXT NOT NULL,
  feature TEXT NOT NULL,
  outcome TEXT NOT NULL,
  count INTEGER NOT NULL,
  slow INTEGER NOT NULL,
  PRIMARY KEY (day, app, layout, previous, feature, outcome)
) WITHOUT ROWID;
