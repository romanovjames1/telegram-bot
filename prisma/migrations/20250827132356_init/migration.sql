-- DropForeignKey
ALTER TABLE "public"."Question" DROP CONSTRAINT "Question_correct_option_id_fkey";

-- AlterTable
ALTER TABLE "public"."Question" ALTER COLUMN "correct_option_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "public"."Question" ADD CONSTRAINT "Question_correct_option_id_fkey" FOREIGN KEY ("correct_option_id") REFERENCES "public"."Option"("id") ON DELETE SET NULL ON UPDATE CASCADE;
