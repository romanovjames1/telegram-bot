/*
  Warnings:

  - Added the required column `test_id` to the `Answer` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "public"."Answer" ADD COLUMN     "test_id" INTEGER NOT NULL;

-- AddForeignKey
ALTER TABLE "public"."Answer" ADD CONSTRAINT "Answer_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "public"."Test"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
