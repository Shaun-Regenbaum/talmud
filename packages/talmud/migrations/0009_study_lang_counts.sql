CREATE TABLE study_lang_counts (
  day TEXT NOT NULL,
  app TEXT NOT NULL,
  lang TEXT NOT NULL,
  layout TEXT NOT NULL,
  opens INTEGER NOT NULL,
  actions INTEGER NOT NULL,
  PRIMARY KEY (day, app, lang, layout)
) WITHOUT ROWID;
