-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('UPCOMING', 'WAITING_ROOM', 'BOOKING_OPEN', 'SOLD_OUT', 'COMPLETED');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('WAITING', 'ELIGIBLE', 'BOOKED', 'EXPIRED', 'SKIPPED');

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "description" TEXT,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "ticketCount" INTEGER NOT NULL,
    "ticketsRemaining" INTEGER NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'UPCOMING',
    "waitingRoomSeconds" INTEGER,
    "waitingRoomEndsAt" TIMESTAMP(3),
    "admissionWindowSeconds" INTEGER NOT NULL DEFAULT 8,
    "admissionWindowEndsAt" TIMESTAMP(3),
    "admissionProcessed" BOOLEAN NOT NULL DEFAULT false,
    "lockDurationSeconds" INTEGER,
    "currentServingNumber" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QueueEntry" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "queueNumber" INTEGER,
    "status" "QueueStatus" NOT NULL DEFAULT 'WAITING',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QueueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketLock" (
    "id" TEXT NOT NULL,
    "queueEntryId" TEXT NOT NULL,
    "lockedUntil" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketLock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QueueEntry_eventId_status_idx" ON "QueueEntry"("eventId", "status");

-- CreateIndex
CREATE INDEX "QueueEntry_eventId_queueNumber_idx" ON "QueueEntry"("eventId", "queueNumber");

-- CreateIndex
CREATE UNIQUE INDEX "QueueEntry_eventId_sessionId_key" ON "QueueEntry"("eventId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketLock_queueEntryId_key" ON "TicketLock"("queueEntryId");

-- CreateIndex
CREATE INDEX "TicketLock_active_lockedUntil_idx" ON "TicketLock"("active", "lockedUntil");

-- AddForeignKey
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketLock" ADD CONSTRAINT "TicketLock_queueEntryId_fkey" FOREIGN KEY ("queueEntryId") REFERENCES "QueueEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
