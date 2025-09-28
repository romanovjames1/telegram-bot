-- AlterTable
CREATE SEQUENCE "public".answers_id_seq;
ALTER TABLE "public"."Answers" ALTER COLUMN "id" SET DEFAULT nextval('"public".answers_id_seq');
ALTER SEQUENCE "public".answers_id_seq OWNED BY "public"."Answers"."id";

-- AlterTable
CREATE SEQUENCE "public".option_id_seq;
ALTER TABLE "public"."Option" ALTER COLUMN "id" SET DEFAULT nextval('"public".option_id_seq');
ALTER SEQUENCE "public".option_id_seq OWNED BY "public"."Option"."id";

-- AlterTable
CREATE SEQUENCE "public".question_id_seq;
ALTER TABLE "public"."Question" ALTER COLUMN "id" SET DEFAULT nextval('"public".question_id_seq');
ALTER SEQUENCE "public".question_id_seq OWNED BY "public"."Question"."id";

-- AlterTable
CREATE SEQUENCE "public".test_id_seq;
ALTER TABLE "public"."Test" ALTER COLUMN "id" SET DEFAULT nextval('"public".test_id_seq');
ALTER SEQUENCE "public".test_id_seq OWNED BY "public"."Test"."id";

-- AlterTable
CREATE SEQUENCE "public".user_id_seq;
ALTER TABLE "public"."User" ALTER COLUMN "id" SET DEFAULT nextval('"public".user_id_seq');
ALTER SEQUENCE "public".user_id_seq OWNED BY "public"."User"."id";
