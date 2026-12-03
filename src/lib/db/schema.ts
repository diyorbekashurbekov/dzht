import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  AnswerKey,
  AnswerResponse,
  QuestionContent,
  QuestionType,
  TestKind,
} from "../assess/types";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();

/* ───────────── Пайдаланушылар және рұқсат ───────────── */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    googleSub: text("google_sub").notNull(),
    email: text("email").notNull(),
    /** Gmail нүктелерін ескермейтін салыстыру кілті (a.b@gmail.com = ab@gmail.com). */
    emailKey: text("email_key").notNull(),
    name: text("name").notNull().default(""),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_google_sub_key").on(t.googleSub), index("users_email_key_idx").on(t.emailKey)],
).enableRLS();

export const sessions = pgTable(
  "sessions",
  {
    /** Cookie-дегі кілттің SHA-256 хэші. Кілттің өзі дерекқорда сақталмайды. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
).enableRLS();

export const accessGrants = pgTable(
  "access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    emailKey: text("email_key").notNull(),
    note: text("note").notNull().default(""),
    grantedBy: uuid("granted_by").references(() => users.id, { onDelete: "set null" }),
    grantedAt: ts("granted_at").notNull().defaultNow(),
    revokedAt: ts("revoked_at"),
  },
  (t) => [uniqueIndex("access_grants_email_key").on(t.emailKey)],
).enableRLS();

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
}).enableRLS();

/* ───────────── Курс мазмұны ───────────── */

export const topics = pgTable(
  "topics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    period: text("period").notNull().default(""),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("topics_position_idx").on(t.position)],
).enableRLS();

export type MaterialKind = "video" | "block" | "test";

/** Тақырыптағы бір материал. Оқушы прогресі осы id-ге байланады, сондықтан файл ауысса да жоғалмайды. */
export const materials = pgTable(
  "materials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MaterialKind>().notNull(),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    currentVersionId: uuid("current_version_id"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("materials_topic_idx").on(t.topicId, t.position)],
).enableRLS();

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type VersionStatus = "uploading" | "processing" | "ready" | "failed";

export const materialVersions = pgTable(
  "material_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    materialId: uuid("material_id")
      .notNull()
      .references(() => materials.id, { onDelete: "cascade" }),
    status: text("status").$type<VersionStatus>().notNull().default("uploading"),
    storageKey: text("storage_key").notNull(),
    originalName: text("original_name").notNull().default(""),
    contentType: text("content_type").notNull().default(""),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
    durationSeconds: real("duration_seconds"),
    /** Мұғалім камерасының кадрдағы орны (0–1 аралығында). Су белгісі оны айналып өтеді. */
    cameraZone: jsonb("camera_zone").$type<Zone | null>(),
    pageCount: integer("page_count").notNull().default(0),
    warnings: jsonb("warnings")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("material_versions_material_idx").on(t.materialId)],
).enableRLS();

export const documentPages = pgTable(
  "document_pages",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => materialVersions.id, { onDelete: "cascade" }),
    pageNo: integer("page_no").notNull(),
    html: text("html").notNull(),
  },
  (t) => [primaryKey({ columns: [t.versionId, t.pageNo] })],
).enableRLS();

/** Блок ішіндегі және сұрақтардағы суреттер. */
export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    versionId: uuid("version_id").references(() => materialVersions.id, { onDelete: "cascade" }),
    testId: uuid("test_id"),
    createdAt: createdAt(),
  },
  (t) => [index("assets_version_idx").on(t.versionId), index("assets_test_idx").on(t.testId)],
).enableRLS();

/** Браузерден қоймаға тікелей жүктеу. */
export const uploads = pgTable("uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  purpose: text("purpose").$type<"video" | "block" | "import">().notNull(),
  storageKey: text("storage_key").notNull(),
  multipartId: text("multipart_id").notNull(),
  versionId: uuid("version_id").references(() => materialVersions.id, { onDelete: "cascade" }),
  testId: uuid("test_id"),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
}).enableRLS();

/* ───────────── Тесттер ───────────── */

export const tests = pgTable(
  "tests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").$type<TestKind>().notNull(),
    /** Тақырып тесті үшін ғана толтырылады. */
    materialId: uuid("material_id").references(() => materials.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    /** ДЖТ нұсқасы үшін. Тақырып тестінің жариялануы materials.is_published арқылы. */
    isPublished: boolean("is_published").notNull().default(false),
    revision: integer("revision").notNull().default(1),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tests_material_key").on(t.materialId)],
).enableRLS();

export const passages = pgTable(
  "passages",
  {
    id: uuid("id").primaryKey(),
    testId: uuid("test_id")
      .notNull()
      .references(() => tests.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("passages_test_idx").on(t.testId)],
).enableRLS();

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey(),
    testId: uuid("test_id")
      .notNull()
      .references(() => tests.id, { onDelete: "cascade" }),
    passageId: uuid("passage_id").references(() => passages.id, { onDelete: "set null" }),
    type: text("type").$type<QuestionType>().notNull(),
    prompt: text("prompt").notNull(),
    imageId: uuid("image_id").references(() => assets.id, { onDelete: "set null" }),
    content: jsonb("content").$type<QuestionContent>().notNull(),
    position: integer("position").notNull(),
    /** Кілті толық емес сұрақ оқушыға көрсетілмейді. */
    isComplete: boolean("is_complete").notNull().default(false),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("questions_test_idx").on(t.testId, t.position)],
).enableRLS();

/** Дұрыс жауаптар әдейі бөлек кестеде: оқушыға сұрақ жіберетін код бұл кестені оқымайды. */
export const questionKeys = pgTable("question_keys", {
  questionId: uuid("question_id")
    .primaryKey()
    .references(() => questions.id, { onDelete: "cascade" }),
  key: jsonb("key").$type<AnswerKey>().notNull(),
  explanation: text("explanation").notNull().default(""),
  lessonId: uuid("lesson_id").references(() => materials.id, { onDelete: "set null" }),
  lessonSeconds: integer("lesson_seconds"),
}).enableRLS();

export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    testId: uuid("test_id")
      .notNull()
      .references(() => tests.id, { onDelete: "cascade" }),
    questionIds: uuid("question_ids").array().notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    submittedAt: ts("submitted_at"),
    score: integer("score"),
    maxScore: integer("max_score"),
  },
  (t) => [
    index("attempts_user_test_idx").on(t.userId, t.testId),
    /** Бір оқушыда бір тест бойынша тек бір аяқталмаған талпыныс болады. */
    uniqueIndex("attempts_open_key")
      .on(t.userId, t.testId)
      .where(sql`submitted_at is null`),
  ],
).enableRLS();

export const attemptAnswers = pgTable(
  "attempt_answers",
  {
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    response: jsonb("response").$type<AnswerResponse>().notNull(),
    /** Құрылғыдағы жауап нөмірі: кешігіп келген ескі сақтау жаңасын баспайды. */
    seq: bigint("seq", { mode: "number" }).notNull().default(0),
    checkedAt: ts("checked_at"),
    isCorrect: boolean("is_correct"),
    points: integer("points"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.attemptId, t.questionId] }),
    index("attempt_answers_question_idx").on(t.questionId),
  ],
).enableRLS();

/* ───────────── Прогресс ───────────── */

export const videoProgress = pgTable(
  "video_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    materialId: uuid("material_id")
      .notNull()
      .references(() => materials.id, { onDelete: "cascade" }),
    positionSeconds: real("position_seconds").notNull().default(0),
    completedAt: ts("completed_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.materialId] }),
    index("video_progress_recent_idx").on(t.userId, t.updatedAt),
  ],
).enableRLS();

export const blockProgress = pgTable(
  "block_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    materialId: uuid("material_id")
      .notNull()
      .references(() => materials.id, { onDelete: "cascade" }),
    pageNo: integer("page_no").notNull().default(1),
    completedAt: ts("completed_at"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.materialId] })],
).enableRLS();
