-- Run once in the SQL Editor of the NEW, EMPTY Ajnavi Neon database.
-- Intentionally fails on existing tables instead of altering existing data.
BEGIN;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "roomId" varchar(80) NOT NULL,
  "reporterSocketId" varchar(80) NOT NULL,
  "reportedSocketId" varchar(80),
  reason varchar(120) NOT NULL,
  "createdAt" timestamp NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "roomId" varchar(80) NOT NULL,
  mode varchar(20) NOT NULL DEFAULT 'text',
  "sharedInterests" text NOT NULL DEFAULT '',
  "startedAt" timestamp NOT NULL DEFAULT now(),
  "endedAt" timestamptz
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  email varchar(120) NOT NULL UNIQUE,
  name varchar(60) NOT NULL DEFAULT 'Stranger',
  gender varchar(30) NOT NULL DEFAULT 'prefer-not-to-say',
  country varchar(60) NOT NULL DEFAULT 'India',
  bio varchar(200) NOT NULL DEFAULT '',
  interests text NOT NULL DEFAULT 'Music,Tech',
  "over18" boolean NOT NULL DEFAULT true,
  "createdAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now()
);
COMMIT;
