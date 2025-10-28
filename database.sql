PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE habits (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      completed_at TEXT,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    , user_id TEXT);
CREATE TABLE days (
      date TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      diary_entry TEXT,
      color TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    , user_id TEXT);
INSERT INTO "days" VALUES('2025-08-09','Phone research.',NULL,'red','2025-10-03T12:28:29.211Z','2025-10-03T12:32:33.155Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-10','Rhythm of War. TV. Experimenting with Zen MCP.',NULL,'red','2025-10-03T12:32:03.788Z','2025-10-03T12:42:47.155Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-01','Exploring opencode, setup issues, minimal work.',NULL,'yellow','2025-10-03T12:32:46.460Z','2025-10-03T12:32:52.386Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-02','Amma''s birthday. Went to Marroni - Stroganoff was good. Worked on Tracker UI shell/layout design',NULL,'green','2025-10-03T12:33:49.172Z','2025-10-03T12:33:49.172Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-11','Experimenting with Zen MCP.',NULL,'red','2025-10-03T12:43:05.596Z','2025-10-03T12:43:05.596Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-12','Software development plan for crypto signal — 4h.',NULL,'yellow','2025-10-03T12:43:12.228Z','2025-10-03T12:43:12.228Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-13','Medicine optimize. Double-sided printing. So stupid.',NULL,'red','2025-10-03T12:43:20.916Z','2025-10-03T12:43:20.916Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-14','Medicine authenticity. Such a waste of time.',NULL,'red','2025-10-03T12:43:29.292Z','2025-10-03T12:43:29.292Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-15','Medicine authenticity check. Travel to Chennai.',NULL,'red','2025-10-03T12:43:37.365Z','2025-10-03T12:43:37.365Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-16','Thatha’s house. Viji Perima’s house. Maithu function.',NULL,'yellow','2025-10-03T12:43:45.509Z','2025-10-03T12:43:45.509Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-17','Travel to Bangalore. Rest. Appa Mind Map.',NULL,'yellow','2025-10-03T12:43:51.845Z','2025-10-03T12:43:51.845Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-18','Can’t even tell you. Medicines. Getting codex set up.',NULL,'yellow','2025-10-03T12:44:01.837Z','2025-10-03T12:44:32.646Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-19','Getting used to codex. Crypto signals.',NULL,'green','2025-10-03T12:44:40.727Z','2025-10-03T12:44:40.727Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-20','Some progress on crypto signals. Need to go faster.',NULL,'yellow','2025-10-03T12:44:49.991Z','2025-10-03T12:45:12.304Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-21','Progress on crypto signals. Somewhat distracted.',NULL,'yellow','2025-10-03T12:44:56.518Z','2025-10-03T12:44:56.518Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-08-31','Badminton, lunch with Appa at Palms (retirement), F1.',NULL,'yellow','2025-10-03T12:45:32.063Z','2025-10-03T12:45:32.063Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-02','Tool exploring (opencode), some progress with crypto signals. I really need to finish that quickly.',NULL,'yellow','2025-10-03T12:46:05.258Z','2025-10-03T12:46:05.258Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-03','Extensive work on rocky.',NULL,'yellow','2025-10-03T12:46:24.058Z','2025-10-03T12:46:24.058Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-01','interactive feedback mcp setup. For the amount of convenience its giving me, too too much time went down the drain',NULL,'yellow','2025-10-03T14:02:53.911Z','2025-10-03T14:02:53.911Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-30','Nuxt and tracker app setup',NULL,'yellow','2025-10-03T16:23:59.323Z','2025-10-03T16:24:17.459Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-29','procrastinated on PR research, Nuxt setup',NULL,'red','2025-10-03T16:25:57.678Z','2025-10-03T16:25:57.678Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-03','made progress on dairyview card layout, sidebar and backend. Good progress. Got into a rhythm sitting on the dining table.',NULL,'green','2025-10-03T16:50:22.664Z','2025-10-07T18:22:38.841Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-20','left for Goa, run to catch flight, Baga beach, mangrove kayaking, dinner at Sussegado',NULL,'yellow','2025-10-04T10:12:27.870Z','2025-10-04T10:12:27.870Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-21','bungee jumping, lunch at seashell spice, dinner cruise',NULL,'green','2025-10-04T10:41:32.781Z','2025-10-04T10:41:48.060Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-22','water sports, lunch at Sussegado, Calangute beach',NULL,'yellow','2025-10-04T10:42:39.335Z','2025-10-04T10:42:44.687Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-23','back to Bangalore, relax',NULL,'yellow','2025-10-04T10:43:01.765Z','2025-10-04T10:43:07.400Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-04','badminton, fixed backend issues with tracker app, singapore gp quali',NULL,'green','2025-10-04T16:34:02.458Z','2025-10-04T16:34:02.458Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-28','Youtube, phone research (why? so dumb), procrastination',NULL,'red','2025-10-04T16:42:01.268Z','2025-10-04T16:42:01.268Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-27','badminton, procrastination',NULL,'red','2025-10-04T16:42:31.177Z','2025-10-04T16:42:31.177Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-26','tracker app planning',NULL,'yellow','2025-10-04T16:44:01.178Z','2025-10-04T16:44:01.178Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-09-12','hotel and flight booking for Goa trip',NULL,'yellow','2025-10-04T16:55:14.673Z','2025-10-04T17:09:10.156Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-05','badminton, onedrive setup, singapore gp, diffuse time on phone',NULL,'yellow','2025-10-05T15:59:00.243Z','2025-10-06T06:44:51.655Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-06','was dedicated, didn''t get distracted. Finished some UI styles, but need to focus on the important things','','green','2025-10-07T05:29:53.773Z','2025-10-07T06:29:04.580Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-07','had issues with saving files, also gpt-5 was slow, watched some Alice in Borderland, mostly frustrating trying to get back what was achieved yesterday',NULL,'yellow','2025-10-07T16:40:41.231Z','2025-10-07T16:40:41.231Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-08','did some design work, but too much time on Netflix',NULL,'yellow','2025-10-08T16:58:20.331Z','2025-10-08T16:58:20.331Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-09','wasted some time trying opencode and the right AI setup, did some UI work on habit view, Varun sangeeth',NULL,'yellow','2025-10-09T17:19:35.825Z','2025-10-09T17:19:49.104Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-10','Worked hard. copilot and claude code were frustrating at times. Built out the login screen, wired up some of the backend.',NULL,'green','2025-10-10T17:05:27.475Z','2025-10-10T17:05:27.475Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-11','badminton, netflix, some work on Auth',NULL,'yellow','2025-10-12T16:36:35.824Z','2025-10-12T16:36:35.824Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-12','badminton, netflix, trademark analysis',replace('I really regretted not going out this weekend. Could have gone to Swapbook and didn''t register for 11am club on time. Staying at home all days of the week is depressing. I need to go out and meet people, have a different environment. This is important for my wellbeing. \n\nFor next weekend, I''m going to minimally setup Mingle for personal use and plan the South BLR hangout that I''ve had in mind. And ask girls out without getting too affected. Lessons learnt, small steps.','\n',char(10)),'yellow','2025-10-12T16:39:21.453Z','2025-10-12T16:39:21.453Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-13','improved auth flow, almost done.',NULL,'green','2025-10-13T15:14:18.419Z','2025-10-13T15:14:18.419Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-14','worked on persistant errors with integrating the db with auth',NULL,'green','2025-10-15T09:49:52.977Z','2025-10-15T10:43:49.039Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-15','watched some Running Man in the afternoon, completed auth and db integration, preferences saving and ui design changes for mvp1',NULL,'yellow','2025-10-15T10:48:51.414Z','2025-10-15T16:53:17.854Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2024-12-23','test',NULL,'yellow','2025-10-15T13:57:43.021Z','2025-10-15T13:57:43.021Z','3e1034b5-dc0a-4c4f-8b9a-5f4783adc37f');
INSERT INTO "days" VALUES('2025-10-16','too much screen time, did some basic changes to app - user prefs, font, auto-imports, worked on getting local version of mingle up',NULL,'yellow','2025-10-16T17:11:28.015Z','2025-10-16T17:13:18.307Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-17','too much time on the phone, worked on getting local mingle up, but was inefficient and had more tiny issues than I thought (and whatsapp changes)',NULL,'yellow','2025-10-17T17:12:33.151Z','2025-10-17T17:16:17.138Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-18','badminton, some diffuse stuff with AI on expat life, F1 sprint quali and gp Austin, resolved some issues with mingle local','I can''t treat prompting AI like a pastime. It has to have a goal. Or else its just like any other kind of procrastination. I''ve been asking too much unimportant questions regarding relocation, when I already have enough clarity for now.','yellow','2025-10-18T18:30:44.370Z','2025-10-18T18:30:44.370Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-19','badminton, f1 austin quali, Dolly house party',NULL,'yellow','2025-10-20T11:41:28.758Z','2025-10-20T11:41:28.758Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-20','austin gp, netflix and youtube - alice in borderland, chores',NULL,'red','2025-10-20T16:16:18.881Z','2025-10-20T16:16:18.881Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-21','running man, made strategy for hair and bought',NULL,'yellow','2025-10-21T15:48:29.526Z','2025-10-21T15:48:29.526Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-22','good progress, fixed the month and weekflow views, worked on basic landing page',NULL,'green','2025-10-22T16:30:02.918Z','2025-10-24T06:57:15.107Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-23','Was struck on the semantic coloring setup in Nuxt, watched Materialists',NULL,'green','2025-10-23T19:08:53.241Z','2025-10-24T15:20:44.338Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-24','fixed the app.config issue, made some UI updates, showed demo to parents',NULL,'green','2025-10-24T13:05:13.579Z','2025-10-24T16:02:31.252Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-25','badminton, reading Seven Husbands of Evelyn Hugo, when life gives you tangerines with Amma',NULL,'yellow','2025-10-25T15:31:41.395Z','2025-10-25T15:31:41.395Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-26','badminton, finished seven husbands of evelyn Hugo, meetup with Ganesh and chitha at Matteo, let it linger book club',NULL,'green','2025-10-26T16:52:11.687Z','2025-10-26T16:52:11.687Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-27','mexico gp, some UI work',NULL,'yellow','2025-10-27T10:45:45.583Z','2025-10-27T16:05:26.955Z','6bdaf4f4-0859-467c-a067-c31613a6f52c');
INSERT INTO "days" VALUES('2025-10-28','test',NULL,'neutral','2025-10-28T06:15:35.793Z','2025-10-28T06:15:35.793Z','ebe3b657-6ef4-4948-a2a7-c748648aaf57');
CREATE TABLE day_habits (
      day_date TEXT NOT NULL,
      habit_id TEXT NOT NULL, user_id TEXT,
      PRIMARY KEY (day_date, habit_id),
      FOREIGN KEY (day_date) REFERENCES days(date) ON DELETE CASCADE,
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );
CREATE TABLE _hub_migrations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);
INSERT INTO "_hub_migrations" VALUES(1,'0001_add-indexes','2025-10-03 17:03:59');
INSERT INTO "_hub_migrations" VALUES(2,'0002_user_scope','2025-10-14 11:04:53');
INSERT INTO "_hub_migrations" VALUES(3,'0003_enforce_user_scope','2025-10-14 17:58:22');
INSERT INTO "_hub_migrations" VALUES(4,'0004_user_preferences','2025-10-15 14:43:13');
INSERT INTO "_hub_migrations" VALUES(5,'0000_init','2025-10-28 06:04:36');
CREATE TABLE user_preferences (
  user_id TEXT PRIMARY KEY,
  prefs TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO "user_preferences" VALUES('6bdaf4f4-0859-467c-a067-c31613a6f52c','{"diaryLayout":"week-flow","mode":"recent","showMonthFlowWeekSeparator":false,"expandMonthsWithData":false,"theme":"dark","bodyFont":"outfit","titleFont":"outfit"}','2025-10-28T06:20:50.415Z');
INSERT INTO "user_preferences" VALUES('3e1034b5-dc0a-4c4f-8b9a-5f4783adc37f','{"diaryLayout":"calendar","mode":"recent","showMonthFlowWeekSeparator":false,"expandMonthsWithData":false,"theme":"dark","bodyFont":"source-sans-pro","titleFont":"outfit","neutralColor":"neutral"}','2025-10-23T10:42:36.225Z');
INSERT INTO "user_preferences" VALUES('ebe3b657-6ef4-4948-a2a7-c748648aaf57','{"diaryLayout":"calendar","mode":"recent","showMonthFlowWeekSeparator":false,"expandMonthsWithData":false,"theme":"dark","bodyFont":"outfit","titleFont":"outfit"}','2025-10-24T15:06:01.524Z');
CREATE TABLE messages (id INTEGER PRIMARY KEY, text TEXT, created_at INTEGER);
DELETE FROM sqlite_sequence;
INSERT INTO "sqlite_sequence" VALUES('_hub_migrations',5);
CREATE INDEX idx_days_date ON days(date);
CREATE INDEX idx_day_habits_day_date ON day_habits(day_date);
CREATE INDEX idx_day_habits_habit_id ON day_habits(habit_id);
CREATE UNIQUE INDEX ux_habits_user ON habits(user_id, id);
CREATE UNIQUE INDEX ux_days_user ON days(user_id, date);
CREATE UNIQUE INDEX ux_day_habits_user ON day_habits(user_id, day_date, habit_id);
CREATE TRIGGER habits_require_user_id
BEFORE INSERT ON habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for habits');
END;
CREATE TRIGGER days_require_user_id
BEFORE INSERT ON days
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for days');
END;
CREATE TRIGGER day_habits_require_user_id
BEFORE INSERT ON day_habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id required for day_habits');
END;
CREATE TRIGGER habits_user_id_immutable
BEFORE UPDATE OF user_id ON habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;
CREATE TRIGGER days_user_id_immutable
BEFORE UPDATE OF user_id ON days
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;
CREATE TRIGGER day_habits_user_id_immutable
BEFORE UPDATE OF user_id ON day_habits
FOR EACH ROW WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'user_id cannot be null');
END;
