-- AlterTable
ALTER TABLE "Bill" ADD COLUMN     "isSubscription" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastReviewedOn" DATE;
