-- CreateTable
CREATE TABLE "cert_waitlist_entries" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "course_id" UUID,
    "event_id" UUID,
    "attendee_name" TEXT NOT NULL,
    "attendee_email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "notified_at" TIMESTAMP(3),
    "last_error" TEXT,

    CONSTRAINT "cert_waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cert_waitlist_entries_company_id_notified_at_idx" ON "cert_waitlist_entries"("company_id", "notified_at");

-- CreateIndex
CREATE UNIQUE INDEX "cert_waitlist_entries_course_id_attendee_email_key" ON "cert_waitlist_entries"("course_id", "attendee_email");

-- CreateIndex
CREATE UNIQUE INDEX "cert_waitlist_entries_event_id_attendee_email_key" ON "cert_waitlist_entries"("event_id", "attendee_email");

-- AddForeignKey
ALTER TABLE "cert_waitlist_entries" ADD CONSTRAINT "cert_waitlist_entries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cert_waitlist_entries" ADD CONSTRAINT "cert_waitlist_entries_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "accredited_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cert_waitlist_entries" ADD CONSTRAINT "cert_waitlist_entries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Exactly one of course_id / event_id (hand-written; Prisma cannot express it).
ALTER TABLE "cert_waitlist_entries" ADD CONSTRAINT "cert_waitlist_entries_one_link_chk" CHECK ((course_id IS NULL) <> (event_id IS NULL));
