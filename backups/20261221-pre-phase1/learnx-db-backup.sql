-- MySQL dump 10.13  Distrib 8.0.45, for Win64 (x86_64)
--
-- Host: localhost    Database: learnx
-- ------------------------------------------------------
-- Server version	8.0.45

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `_prisma_migrations`
--

DROP TABLE IF EXISTS `_prisma_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `_prisma_migrations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `checksum` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `finished_at` datetime(3) DEFAULT NULL,
  `migration_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `logs` text COLLATE utf8mb4_unicode_ci,
  `rolled_back_at` datetime(3) DEFAULT NULL,
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `applied_steps_count` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `_prisma_migrations`
--

LOCK TABLES `_prisma_migrations` WRITE;
/*!40000 ALTER TABLE `_prisma_migrations` DISABLE KEYS */;
INSERT INTO `_prisma_migrations` VALUES ('cc0d28e9-f75c-47ee-b74d-036e482d1db2','f08372ad2edc4e1341595b754f6589c5e14e91166cd223bb81f1cbcbcb65aa8c','2026-12-21 07:38:56.417','20261221073851_init',NULL,NULL,'2026-12-21 07:38:51.718',1);
/*!40000 ALTER TABLE `_prisma_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `administrators`
--

DROP TABLE IF EXISTS `administrators`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `administrators` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `designation` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Administrator',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `administrators_userId_key` (`userId`),
  CONSTRAINT `administrators_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `administrators`
--

LOCK TABLES `administrators` WRITE;
/*!40000 ALTER TABLE `administrators` DISABLE KEYS */;
INSERT INTO `administrators` VALUES ('cmxwyrkm8001fz3pkzrlk3r5j','cmxwyrkm8001ez3pkjttu9sal','Principal Administrator','2026-12-21 07:38:58.208');
/*!40000 ALTER TABLE `administrators` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `announcements`
--

DROP TABLE IF EXISTS `announcements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `announcements` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(260) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bodyEn` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `bodyTa` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `scope` enum('INSTITUTION','GRADE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INSTITUTION',
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `authorUserId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `isPinned` tinyint(1) NOT NULL DEFAULT '0',
  `publishedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `announcements_scope_gradeId_publishedAt_idx` (`scope`,`gradeId`,`publishedAt`),
  KEY `announcements_gradeId_fkey` (`gradeId`),
  KEY `announcements_authorUserId_fkey` (`authorUserId`),
  CONSTRAINT `announcements_authorUserId_fkey` FOREIGN KEY (`authorUserId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `announcements_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `announcements`
--

LOCK TABLES `announcements` WRITE;
/*!40000 ALTER TABLE `announcements` DISABLE KEYS */;
/*!40000 ALTER TABLE `announcements` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `assignment_submissions`
--

DROP TABLE IF EXISTS `assignment_submissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `assignment_submissions` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `assignmentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `answerText` text COLLATE utf8mb4_unicode_ci,
  `fileKey` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fileName` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `mimeType` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sizeBytes` int DEFAULT NULL,
  `submittedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `status` enum('SUBMITTED','GRADED','LATE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SUBMITTED',
  `marks` decimal(6,2) DEFAULT NULL,
  `feedback` text COLLATE utf8mb4_unicode_ci,
  `gradedByTeacherId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gradedAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `assignment_submissions_assignmentId_studentId_key` (`assignmentId`,`studentId`),
  KEY `assignment_submissions_studentId_status_idx` (`studentId`,`status`),
  KEY `assignment_submissions_gradedByTeacherId_fkey` (`gradedByTeacherId`),
  CONSTRAINT `assignment_submissions_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `assignments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_submissions_gradedByTeacherId_fkey` FOREIGN KEY (`gradedByTeacherId`) REFERENCES `teachers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `assignment_submissions_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `assignment_submissions`
--

LOCK TABLES `assignment_submissions` WRITE;
/*!40000 ALTER TABLE `assignment_submissions` DISABLE KEYS */;
/*!40000 ALTER TABLE `assignment_submissions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `assignments`
--

DROP TABLE IF EXISTS `assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `assignments` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `topicId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `teacherId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(260) COLLATE utf8mb4_unicode_ci NOT NULL,
  `instructionsEn` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `instructionsTa` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `attachmentKey` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attachmentName` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `maxMarks` decimal(6,2) NOT NULL DEFAULT '100.00',
  `dueDate` datetime(3) NOT NULL,
  `isPublished` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `assignments_gradeId_subjectId_dueDate_idx` (`gradeId`,`subjectId`,`dueDate`),
  KEY `assignments_subjectId_fkey` (`subjectId`),
  KEY `assignments_topicId_fkey` (`topicId`),
  KEY `assignments_teacherId_fkey` (`teacherId`),
  CONSTRAINT `assignments_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `assignments_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `assignments_teacherId_fkey` FOREIGN KEY (`teacherId`) REFERENCES `teachers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `assignments_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `assignments`
--

LOCK TABLES `assignments` WRITE;
/*!40000 ALTER TABLE `assignments` DISABLE KEYS */;
/*!40000 ALTER TABLE `assignments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `attendance_records`
--

DROP TABLE IF EXISTS `attendance_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_records` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `date` date NOT NULL,
  `status` enum('PRESENT','ABSENT','LATE','EXCUSED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `remarks` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `markedByUserId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `overriddenByAdminId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `attendance_records_studentId_gradeId_date_key` (`studentId`,`gradeId`,`date`),
  KEY `attendance_records_gradeId_date_idx` (`gradeId`,`date`),
  KEY `attendance_records_markedByUserId_fkey` (`markedByUserId`),
  KEY `attendance_records_overriddenByAdminId_fkey` (`overriddenByAdminId`),
  CONSTRAINT `attendance_records_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `attendance_records_markedByUserId_fkey` FOREIGN KEY (`markedByUserId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `attendance_records_overriddenByAdminId_fkey` FOREIGN KEY (`overriddenByAdminId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `attendance_records_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `attendance_records`
--

LOCK TABLES `attendance_records` WRITE;
/*!40000 ALTER TABLE `attendance_records` DISABLE KEYS */;
/*!40000 ALTER TABLE `attendance_records` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `audit_logs`
--

DROP TABLE IF EXISTS `audit_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `audit_logs` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `actorUserId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `action` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `entityType` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `entityId` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `detailsJson` json DEFAULT NULL,
  `ipAddress` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `audit_logs_action_createdAt_idx` (`action`,`createdAt`),
  KEY `audit_logs_actorUserId_createdAt_idx` (`actorUserId`,`createdAt`),
  CONSTRAINT `audit_logs_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `audit_logs`
--

LOCK TABLES `audit_logs` WRITE;
/*!40000 ALTER TABLE `audit_logs` DISABLE KEYS */;
INSERT INTO `audit_logs` VALUES ('cmxx6lahl0003z3s07xauqa42','cmxwyrkmq001mz3pky22edvbi','AUTH_LOGIN_SUCCESS','User','cmxwyrkmq001mz3pky22edvbi',NULL,'192.168.1.100','2026-12-21 11:18:02.074'),('cmxx6o3kk000dz3s0r2ypvaau','cmxwyrkm8001ez3pkjttu9sal','AUTH_LOGIN_SUCCESS','User','cmxwyrkm8001ez3pkjttu9sal',NULL,'192.168.1.100','2026-12-21 11:20:13.077');
/*!40000 ALTER TABLE `audit_logs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `bookmarks`
--

DROP TABLE IF EXISTS `bookmarks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bookmarks` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `materialId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `bookmarks_studentId_materialId_key` (`studentId`,`materialId`),
  KEY `bookmarks_materialId_fkey` (`materialId`),
  CONSTRAINT `bookmarks_materialId_fkey` FOREIGN KEY (`materialId`) REFERENCES `learning_materials` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `bookmarks_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `bookmarks`
--

LOCK TABLES `bookmarks` WRITE;
/*!40000 ALTER TABLE `bookmarks` DISABLE KEYS */;
/*!40000 ALTER TABLE `bookmarks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `calendar_events`
--

DROP TABLE IF EXISTS `calendar_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `calendar_events` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(240) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descriptionEn` text COLLATE utf8mb4_unicode_ci,
  `descriptionTa` text COLLATE utf8mb4_unicode_ci,
  `eventType` enum('TERM','HOLIDAY','EXAM','EVENT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `startDate` date NOT NULL,
  `endDate` date NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByAdminId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `calendar_events_startDate_endDate_idx` (`startDate`,`endDate`),
  KEY `calendar_events_gradeId_fkey` (`gradeId`),
  KEY `calendar_events_createdByAdminId_fkey` (`createdByAdminId`),
  CONSTRAINT `calendar_events_createdByAdminId_fkey` FOREIGN KEY (`createdByAdminId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `calendar_events_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `calendar_events`
--

LOCK TABLES `calendar_events` WRITE;
/*!40000 ALTER TABLE `calendar_events` DISABLE KEYS */;
/*!40000 ALTER TABLE `calendar_events` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `device_tokens`
--

DROP TABLE IF EXISTS `device_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `device_tokens` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fcmToken` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
  `platform` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'android',
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `device_tokens_fcmToken_key` (`fcmToken`),
  KEY `device_tokens_userId_idx` (`userId`),
  CONSTRAINT `device_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device_tokens`
--

LOCK TABLES `device_tokens` WRITE;
/*!40000 ALTER TABLE `device_tokens` DISABLE KEYS */;
/*!40000 ALTER TABLE `device_tokens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `exam_attempts`
--

DROP TABLE IF EXISTS `exam_attempts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `exam_attempts` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `examinationId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attemptNumber` int NOT NULL DEFAULT '1',
  `status` enum('IN_PROGRESS','SUBMITTED','PENDING_MANUAL_GRADING','GRADED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'IN_PROGRESS',
  `startedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expiresAt` datetime(3) NOT NULL,
  `submittedAt` datetime(3) DEFAULT NULL,
  `autoMarks` decimal(7,2) NOT NULL DEFAULT '0.00',
  `manualMarks` decimal(7,2) NOT NULL DEFAULT '0.00',
  `totalMarks` decimal(7,2) NOT NULL DEFAULT '0.00',
  `percentage` decimal(5,2) NOT NULL DEFAULT '0.00',
  `passed` tinyint(1) DEFAULT NULL,
  `gradedByTeacherId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gradedAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `exam_attempts_examinationId_studentId_attemptNumber_key` (`examinationId`,`studentId`,`attemptNumber`),
  KEY `exam_attempts_studentId_status_idx` (`studentId`,`status`),
  KEY `exam_attempts_gradedByTeacherId_fkey` (`gradedByTeacherId`),
  CONSTRAINT `exam_attempts_examinationId_fkey` FOREIGN KEY (`examinationId`) REFERENCES `examinations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_attempts_gradedByTeacherId_fkey` FOREIGN KEY (`gradedByTeacherId`) REFERENCES `teachers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exam_attempts_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `exam_attempts`
--

LOCK TABLES `exam_attempts` WRITE;
/*!40000 ALTER TABLE `exam_attempts` DISABLE KEYS */;
INSERT INTO `exam_attempts` VALUES ('cmxx6moce0005z3s0u9vjabmc','cmxwyrknj0020z3pktgovq3h6','cmxwyrkmq001oz3pkmfzbut62',1,'PENDING_MANUAL_GRADING','2026-12-21 11:19:06.669','2026-12-21 11:39:06.669','2026-12-21 11:19:09.144',2.00,0.00,2.00,40.00,NULL,NULL,NULL);
/*!40000 ALTER TABLE `exam_attempts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `exam_questions`
--

DROP TABLE IF EXISTS `exam_questions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `exam_questions` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `examinationId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `questionId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `marksOverride` decimal(5,2) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `exam_questions_examinationId_questionId_key` (`examinationId`,`questionId`),
  KEY `exam_questions_examinationId_sortOrder_idx` (`examinationId`,`sortOrder`),
  KEY `exam_questions_questionId_fkey` (`questionId`),
  CONSTRAINT `exam_questions_examinationId_fkey` FOREIGN KEY (`examinationId`) REFERENCES `examinations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_questions_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `questions` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `exam_questions`
--

LOCK TABLES `exam_questions` WRITE;
/*!40000 ALTER TABLE `exam_questions` DISABLE KEYS */;
INSERT INTO `exam_questions` VALUES ('cmxwyrknp0021z3pkgksbix16','cmxwyrknj0020z3pktgovq3h6','cmxwyrkn8001wz3pkr2tyczjr',1,NULL),('cmxwyrknp0022z3pkv3n4c280','cmxwyrknj0020z3pktgovq3h6','cmxwyrkng001yz3pkz0953g1a',2,NULL);
/*!40000 ALTER TABLE `exam_questions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `examinations`
--

DROP TABLE IF EXISTS `examinations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `examinations` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdByTeacherId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(260) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descriptionEn` text COLLATE utf8mb4_unicode_ci,
  `descriptionTa` text COLLATE utf8mb4_unicode_ci,
  `examType` enum('PRACTICE_TEST','UNIT_EXAM','MODEL_PAPER','TERM_EXAM') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'UNIT_EXAM',
  `durationMinutes` int NOT NULL,
  `totalMarks` decimal(7,2) NOT NULL,
  `passMarks` decimal(7,2) NOT NULL,
  `startTime` datetime(3) NOT NULL,
  `endTime` datetime(3) NOT NULL,
  `maxAttempts` int NOT NULL DEFAULT '1',
  `showInstantResults` tinyint(1) NOT NULL DEFAULT '1',
  `showExplanations` tinyint(1) NOT NULL DEFAULT '1',
  `showLeaderboard` tinyint(1) NOT NULL DEFAULT '1',
  `isPublished` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `examinations_gradeId_subjectId_isPublished_startTime_idx` (`gradeId`,`subjectId`,`isPublished`,`startTime`),
  KEY `examinations_subjectId_fkey` (`subjectId`),
  KEY `examinations_createdByTeacherId_fkey` (`createdByTeacherId`),
  CONSTRAINT `examinations_createdByTeacherId_fkey` FOREIGN KEY (`createdByTeacherId`) REFERENCES `teachers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `examinations_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `examinations_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `examinations`
--

LOCK TABLES `examinations` WRITE;
/*!40000 ALTER TABLE `examinations` DISABLE KEYS */;
INSERT INTO `examinations` VALUES ('cmxwyrknj0020z3pktgovq3h6','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','cmxwyrkme001hz3pkt08955uy','Grade 10 Algebra Quick Assessment','தரம் 10 அட்சரகணித விரைவுப் பரீட்சை','Includes auto-marked MCQ and teacher-marked short-answer question.','தானியங்கி பல்தேர்வு மற்றும் ஆசிரியர் திருத்தும் சுருக்க வினாக்கள்.','UNIT_EXAM',20,5.00,2.50,'2026-12-21 06:38:58.255','2027-01-20 07:38:58.255',2,1,1,1,1,'2026-12-21 07:38:58.256','2026-12-21 07:38:58.256');
/*!40000 ALTER TABLE `examinations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `fee_records`
--

DROP TABLE IF EXISTS `fee_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fee_records` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `studentId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(220) COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `paidAmount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `currency` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'LKR',
  `dueDate` date NOT NULL,
  `paidAt` datetime(3) DEFAULT NULL,
  `status` enum('PENDING','PARTIAL','PAID','OVERDUE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `receiptNumber` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `remarks` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `recordedByAdminId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fee_records_studentId_status_dueDate_idx` (`studentId`,`status`,`dueDate`),
  KEY `fee_records_recordedByAdminId_fkey` (`recordedByAdminId`),
  CONSTRAINT `fee_records_recordedByAdminId_fkey` FOREIGN KEY (`recordedByAdminId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fee_records_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `fee_records`
--

LOCK TABLES `fee_records` WRITE;
/*!40000 ALTER TABLE `fee_records` DISABLE KEYS */;
/*!40000 ALTER TABLE `fee_records` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `grade_subjects`
--

DROP TABLE IF EXISTS `grade_subjects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `grade_subjects` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `grade_subjects_gradeId_subjectId_key` (`gradeId`,`subjectId`),
  KEY `grade_subjects_subjectId_fkey` (`subjectId`),
  CONSTRAINT `grade_subjects_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `grade_subjects_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `grade_subjects`
--

LOCK TABLES `grade_subjects` WRITE;
/*!40000 ALTER TABLE `grade_subjects` DISABLE KEYS */;
INSERT INTO `grade_subjects` VALUES ('cmxwyrkkv000fz3pknklpzvi9','cmxwyrkjq0000z3pk2w0vomgc','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkky000hz3pk4r118skb','cmxwyrkjt0001z3pk3j7bei7i','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkl0000jz3pk9ccbka47','cmxwyrkjy0002z3pkmnp4srhx','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkl3000lz3pkv40sx8dj','cmxwyrkk10003z3pkp8ckocyz','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkl6000nz3pkaxpnezkz','cmxwyrkk30004z3pkrphcosbd','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkl9000pz3pkwo5qfc8m','cmxwyrkk60005z3pk8x2jn1ub','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrklu0013z3pkfd8kgz7k','cmxwyrkk60005z3pk8x2jn1ub','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrklc000rz3pk7w22vhz2','cmxwyrkk90006z3pk2gof439u','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrklw0015z3pkqn1mcbk2','cmxwyrkk90006z3pk2gof439u','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrklg000tz3pk5hu7e2w2','cmxwyrkkc0007z3pkzu7b7khq','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkly0017z3pkwdh6slxj','cmxwyrkkc0007z3pkzu7b7khq','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrkli000vz3pkr2zdzdfo','cmxwyrkke0008z3pkwt23qdv3','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkm10019z3pk7ijvrh66','cmxwyrkke0008z3pkwt23qdv3','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrkll000xz3pkfmr0j0tm','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkm3001bz3pkrpzpv0c9','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrklo000zz3pkf730gl2p','cmxwyrkkj000az3pku4z6hqcy','cmxwyrkko000cz3pk8vme01iu'),('cmxwyrkm5001dz3pka763uqs2','cmxwyrkkj000az3pku4z6hqcy','cmxwyrkkr000dz3pko0p356tw'),('cmxwyrklr0011z3pkorf8y6x1','cmxwyrkkl000bz3pkw05i04ki','cmxwyrkko000cz3pk8vme01iu');
/*!40000 ALTER TABLE `grade_subjects` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `grades`
--

DROP TABLE IF EXISTS `grades`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `grades` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nameEn` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nameTa` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `levelOrder` int NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `grades_code_key` (`code`),
  UNIQUE KEY `grades_levelOrder_key` (`levelOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `grades`
--

LOCK TABLES `grades` WRITE;
/*!40000 ALTER TABLE `grades` DISABLE KEYS */;
INSERT INTO `grades` VALUES ('cmxwyrkjq0000z3pk2w0vomgc','GRADE_1','Grade 1','தரம் 1',1,1),('cmxwyrkjt0001z3pk3j7bei7i','GRADE_2','Grade 2','தரம் 2',2,1),('cmxwyrkjy0002z3pkmnp4srhx','GRADE_3','Grade 3','தரம் 3',3,1),('cmxwyrkk10003z3pkp8ckocyz','GRADE_4','Grade 4','தரம் 4',4,1),('cmxwyrkk30004z3pkrphcosbd','GRADE_5','Grade 5','தரம் 5',5,1),('cmxwyrkk60005z3pk8x2jn1ub','GRADE_6','Grade 6','தரம் 6',6,1),('cmxwyrkk90006z3pk2gof439u','GRADE_7','Grade 7','தரம் 7',7,1),('cmxwyrkkc0007z3pkzu7b7khq','GRADE_8','Grade 8','தரம் 8',8,1),('cmxwyrkke0008z3pkwt23qdv3','GRADE_9','Grade 9','தரம் 9',9,1),('cmxwyrkkg0009z3pk5ra0pbyz','GRADE_10','Grade 10','தரம் 10',10,1),('cmxwyrkkj000az3pku4z6hqcy','GRADE_11','Grade 11','தரம் 11',11,1),('cmxwyrkkl000bz3pkw05i04ki','AL_COMBINED_MATH','GCE A/L Combined Mathematics','க.பொ.த உயர்தரம் இணைந்த கணிதம்',12,1);
/*!40000 ALTER TABLE `grades` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `institution_settings`
--

DROP TABLE IF EXISTS `institution_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `institution_settings` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'singleton',
  `institutionNameEn` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Selva Education Centre',
  `institutionNameTa` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'செல்வா கல்வி நிலையம்',
  `contactEmail` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `contactPhone` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `addressEn` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `addressTa` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `requireContentApproval` tinyint(1) NOT NULL DEFAULT '1',
  `defaultLanguage` enum('EN','TA') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'EN',
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `institution_settings`
--

LOCK TABLES `institution_settings` WRITE;
/*!40000 ALTER TABLE `institution_settings` DISABLE KEYS */;
INSERT INTO `institution_settings` VALUES ('singleton','Selva Education Centre','செல்வா கல்வி நிலையம்','info@selvaeducation.lk','+94 11 000 0000','Selva Education Centre Campus, Sri Lanka','செல்வா கல்வி நிலையம், இலங்கை',1,'EN','2026-12-21 07:38:58.109');
/*!40000 ALTER TABLE `institution_settings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `learning_materials`
--

DROP TABLE IF EXISTS `learning_materials`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `learning_materials` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `topicId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByUserId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(260) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descriptionEn` text COLLATE utf8mb4_unicode_ci,
  `descriptionTa` text COLLATE utf8mb4_unicode_ci,
  `bodyEn` longtext COLLATE utf8mb4_unicode_ci,
  `bodyTa` longtext COLLATE utf8mb4_unicode_ci,
  `category` enum('TOPIC_LESSON','NOTES','FORMULA','QUICK_MATH','MENTAL_MATH','IQ','MATH_TRICK','STEP_SOLUTION','PRACTICE','DIAGRAM','PRACTICAL','MODEL_PAPER','VIDEO_LESSON') COLLATE utf8mb4_unicode_ci NOT NULL,
  `language` enum('EN','TA','BOTH') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'BOTH',
  `approvalStatus` enum('DRAFT','PENDING','APPROVED','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `approvedByUserId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approvedAt` datetime(3) DEFAULT NULL,
  `rejectionReason` text COLLATE utf8mb4_unicode_ci,
  `publishedAt` datetime(3) DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `learning_materials_gradeId_subjectId_approvalStatus_category_idx` (`gradeId`,`subjectId`,`approvalStatus`,`category`),
  KEY `learning_materials_createdByUserId_idx` (`createdByUserId`),
  KEY `learning_materials_subjectId_fkey` (`subjectId`),
  KEY `learning_materials_topicId_fkey` (`topicId`),
  KEY `learning_materials_approvedByUserId_fkey` (`approvedByUserId`),
  CONSTRAINT `learning_materials_approvedByUserId_fkey` FOREIGN KEY (`approvedByUserId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `learning_materials_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `learning_materials_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `learning_materials_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `learning_materials_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `learning_materials`
--

LOCK TABLES `learning_materials` WRITE;
/*!40000 ALTER TABLE `learning_materials` DISABLE KEYS */;
INSERT INTO `learning_materials` VALUES ('cmxwyrkn4001tz3pklopluklo','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','cmxwyrkmw001qz3pkwwwm86u2','cmxwyrkme001gz3pktspf4dts','Quadratic Formula & Quick Tricks','இருபடிச் சூத்திரம் மற்றும் விரைவு நுட்பங்கள்','Essential formulas, step-by-step worked examples, and mental math shortcuts.','முக்கிய சூத்திரங்கள், படிப்படியான தீர்வுகள் மற்றும் விரைவு கணித நுட்பங்கள்.','For ax² + bx + c = 0, x = (-b ± √(b² - 4ac)) / (2a). Check discriminant Δ = b² - 4ac.','ax² + bx + c = 0 என்பதற்கு x = (-b ± √(b² - 4ac)) / (2a). Δ = b² - 4ac மதிப்பை ஆராய்க.','FORMULA','BOTH','APPROVED','cmxwyrkm8001ez3pkjttu9sal','2026-12-21 07:38:58.238',NULL,'2026-12-21 07:38:58.238',1,'2026-12-21 07:38:58.240','2026-12-21 07:38:58.240'),('cmxwyrkn4001uz3pkf46291f3','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkkr000dz3pko0p356tw','cmxwyrkmz001sz3pk4lsbnfjb','cmxwyrkme001gz3pktspf4dts','Biomolecules Summary Notes','உயிரியல் மூலக்கூறுகள் சுருக்கக் குறிப்புகள்','Functions and laboratory tests for carbohydrates, proteins, and lipids.','காபோவைதரேற்று, புரதம் மற்றும் இலிப்பிட்டுகளுக்கான ஆய்வுகூட சோதனைகள்.','Benedict test detects reducing sugars; Biuret test detects proteins (violet colour).','பெனடிக்ட் சோதனை தாழ்த்தும் வெல்லங்களையும் பயூரெட் சோதனை புரதங்களையும் இனங்காணும்.','NOTES','BOTH','APPROVED','cmxwyrkm8001ez3pkjttu9sal','2026-12-21 07:38:58.238',NULL,'2026-12-21 07:38:58.238',1,'2026-12-21 07:38:58.240','2026-12-21 07:38:58.240');
/*!40000 ALTER TABLE `learning_materials` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `material_files`
--

DROP TABLE IF EXISTS `material_files`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `material_files` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `materialId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fileType` enum('PDF','IMAGE','VIDEO_FILE','VIDEO_LINK') COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(220) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `storageKey` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `originalName` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `mimeType` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sizeBytes` int DEFAULT NULL,
  `externalUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `durationSeconds` int DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `material_files_materialId_idx` (`materialId`),
  CONSTRAINT `material_files_materialId_fkey` FOREIGN KEY (`materialId`) REFERENCES `learning_materials` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `material_files`
--

LOCK TABLES `material_files` WRITE;
/*!40000 ALTER TABLE `material_files` DISABLE KEYS */;
/*!40000 ALTER TABLE `material_files` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `recipientUserId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` enum('ANNOUNCEMENT','MATERIAL','EXAM','ASSIGNMENT','TIMETABLE','APPROVAL','GENERAL') COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(240) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bodyEn` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `bodyTa` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `referenceType` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `referenceId` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `isRead` tinyint(1) NOT NULL DEFAULT '0',
  `readAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `notifications_recipientUserId_isRead_createdAt_idx` (`recipientUserId`,`isRead`,`createdAt`),
  CONSTRAINT `notifications_recipientUserId_fkey` FOREIGN KEY (`recipientUserId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notifications`
--

LOCK TABLES `notifications` WRITE;
/*!40000 ALTER TABLE `notifications` DISABLE KEYS */;
/*!40000 ALTER TABLE `notifications` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `questions`
--

DROP TABLE IF EXISTS `questions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `questions` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `topicId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `createdByTeacherId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `questionType` enum('MCQ','SHORT_ANSWER') COLLATE utf8mb4_unicode_ci NOT NULL,
  `promptEn` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `promptTa` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `diagramKey` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `optionsJson` json DEFAULT NULL,
  `correctOption` varchar(8) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `explanationEn` text COLLATE utf8mb4_unicode_ci,
  `explanationTa` text COLLATE utf8mb4_unicode_ci,
  `sampleAnswerEn` text COLLATE utf8mb4_unicode_ci,
  `sampleAnswerTa` text COLLATE utf8mb4_unicode_ci,
  `marks` decimal(5,2) NOT NULL DEFAULT '1.00',
  `difficulty` enum('EASY','MEDIUM','HARD') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `questions_gradeId_subjectId_topicId_questionType_idx` (`gradeId`,`subjectId`,`topicId`,`questionType`),
  KEY `questions_subjectId_fkey` (`subjectId`),
  KEY `questions_topicId_fkey` (`topicId`),
  KEY `questions_createdByTeacherId_fkey` (`createdByTeacherId`),
  CONSTRAINT `questions_createdByTeacherId_fkey` FOREIGN KEY (`createdByTeacherId`) REFERENCES `teachers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `questions_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `questions_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `questions_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `questions`
--

LOCK TABLES `questions` WRITE;
/*!40000 ALTER TABLE `questions` DISABLE KEYS */;
INSERT INTO `questions` VALUES ('cmxwyrkn8001wz3pkr2tyczjr','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','cmxwyrkmw001qz3pkwwwm86u2','cmxwyrkme001hz3pkt08955uy','MCQ','What are the roots of x² - 5x + 6 = 0?','x² - 5x + 6 = 0 என்ற சமன்பாட்டின் மூலங்கள் யாவை?',NULL,'[{\"key\": \"A\", \"textEn\": \"2 and 3\", \"textTa\": \"2 மற்றும் 3\"}, {\"key\": \"B\", \"textEn\": \"-2 and -3\", \"textTa\": \"-2 மற்றும் -3\"}, {\"key\": \"C\", \"textEn\": \"1 and 6\", \"textTa\": \"1 மற்றும் 6\"}, {\"key\": \"D\", \"textEn\": \"-1 and 6\", \"textTa\": \"-1 மற்றும் 6\"}]','A','(x - 2)(x - 3) = 0, so x = 2 or x = 3.','(x - 2)(x - 3) = 0, எனவே x = 2 அல்லது x = 3.',NULL,NULL,2.00,'EASY',1,'2026-12-21 07:38:58.244','2026-12-21 07:38:58.244'),('cmxwyrkng001yz3pkz0953g1a','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','cmxwyrkmw001qz3pkwwwm86u2','cmxwyrkme001hz3pkt08955uy','SHORT_ANSWER','Show the steps to solve x² + 4x + 4 = 0 by factorization.','காரணிப்படுத்தல் மூலம் x² + 4x + 4 = 0 ஐத் தீர்க்கும் படிகளை எழுதுக.',NULL,NULL,NULL,NULL,NULL,'(x + 2)² = 0 => x = -2','(x + 2)² = 0 => x = -2',3.00,'MEDIUM',1,'2026-12-21 07:38:58.252','2026-12-21 07:38:58.252');
/*!40000 ALTER TABLE `questions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `refresh_tokens`
--

DROP TABLE IF EXISTS `refresh_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `refresh_tokens` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tokenHash` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `deviceInfo` varchar(180) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expiresAt` datetime(3) NOT NULL,
  `revokedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `refresh_tokens_tokenHash_key` (`tokenHash`),
  KEY `refresh_tokens_userId_revokedAt_idx` (`userId`,`revokedAt`),
  CONSTRAINT `refresh_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `refresh_tokens`
--

LOCK TABLES `refresh_tokens` WRITE;
/*!40000 ALTER TABLE `refresh_tokens` DISABLE KEYS */;
INSERT INTO `refresh_tokens` VALUES ('cmxx6lagj0001z3s038eqjnuc','cmxwyrkmq001mz3pky22edvbi','4eee6dd546dfbbd6d836d0320fe0e67c2e63b4bef23e48d7869ac9d61f35c479','Android App','2027-01-20 11:18:02.028','2026-12-21 11:20:01.271','2026-12-21 11:18:02.033'),('cmxx6o3k7000bz3s0bhtoarzl','cmxwyrkm8001ez3pkjttu9sal','be770aac594bae12ae16893c777afec006c9a024079be6b232459688d808b9d4','Android App','2027-01-20 11:20:13.051',NULL,'2026-12-21 11:20:13.063');
/*!40000 ALTER TABLE `refresh_tokens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `student_answers`
--

DROP TABLE IF EXISTS `student_answers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_answers` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attemptId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `questionId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `selectedOption` varchar(8) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `shortAnswerText` text COLLATE utf8mb4_unicode_ci,
  `markingMode` enum('AUTO_MARKED','TEACHER_MARKED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `isCorrect` tinyint(1) DEFAULT NULL,
  `marksAwarded` decimal(5,2) DEFAULT NULL,
  `teacherFeedback` text COLLATE utf8mb4_unicode_ci,
  `gradedAt` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `student_answers_attemptId_questionId_key` (`attemptId`,`questionId`),
  KEY `student_answers_questionId_fkey` (`questionId`),
  CONSTRAINT `student_answers_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `exam_attempts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `student_answers_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `questions` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `student_answers`
--

LOCK TABLES `student_answers` WRITE;
/*!40000 ALTER TABLE `student_answers` DISABLE KEYS */;
INSERT INTO `student_answers` VALUES ('cmxx6mq8y0007z3s0gtpugvbb','cmxx6moce0005z3s0u9vjabmc','cmxwyrkn8001wz3pkr2tyczjr','A',NULL,'AUTO_MARKED',1,2.00,NULL,'2026-12-21 11:19:09.144'),('cmxx6mq930009z3s0kf7hsgrt','cmxx6moce0005z3s0u9vjabmc','cmxwyrkng001yz3pkz0953g1a',NULL,NULL,'TEACHER_MARKED',NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `student_answers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `students`
--

DROP TABLE IF EXISTS `students`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `students` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `admissionNumber` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dateOfBirth` datetime(3) DEFAULT NULL,
  `guardianName` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `guardianPhone` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `address` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `enrolledAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `students_userId_key` (`userId`),
  UNIQUE KEY `students_admissionNumber_key` (`admissionNumber`),
  KEY `students_gradeId_idx` (`gradeId`),
  CONSTRAINT `students_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `students_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `students`
--

LOCK TABLES `students` WRITE;
/*!40000 ALTER TABLE `students` DISABLE KEYS */;
INSERT INTO `students` VALUES ('cmxwyrkmq001oz3pkmfzbut62','cmxwyrkmq001mz3pky22edvbi','SEC-2026-001','cmxwyrkkg0009z3pk5ra0pbyz',NULL,'Prakash R.','+94 77 000 0001',NULL,'2026-12-21 07:38:58.227','2026-12-21 07:38:58.227','2026-12-21 07:38:58.227');
/*!40000 ALTER TABLE `students` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `subjects`
--

DROP TABLE IF EXISTS `subjects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `subjects` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nameEn` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nameTa` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descriptionEn` text COLLATE utf8mb4_unicode_ci,
  `descriptionTa` text COLLATE utf8mb4_unicode_ci,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `subjects_code_key` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `subjects`
--

LOCK TABLES `subjects` WRITE;
/*!40000 ALTER TABLE `subjects` DISABLE KEYS */;
INSERT INTO `subjects` VALUES ('cmxwyrkko000cz3pk8vme01iu','MATH','Mathematics','கணிதம்','Grades 1–11 Mathematics & GCE A/L Combined Mathematics','தரம் 1–11 கணிதம் மற்றும் க.பொ.த உயர்தரம் இணைந்த கணிதம்',1),('cmxwyrkkr000dz3pko0p356tw','SCIENCE','Science','விஞ்ஞானம்','Grades 6–11 Science curriculum, practicals, diagrams & exams','தரம் 6–11 விஞ்ஞானப் பாடத்திட்டம், செயற்பாடுகள் மற்றும் பரீட்சைகள்',1);
/*!40000 ALTER TABLE `subjects` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `support_faqs`
--

DROP TABLE IF EXISTS `support_faqs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `support_faqs` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `questionEn` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `questionTa` varchar(320) COLLATE utf8mb4_unicode_ci NOT NULL,
  `answerEn` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `answerTa` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `sortOrder` int NOT NULL DEFAULT '0',
  `isPublished` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `support_faqs_isPublished_sortOrder_idx` (`isPublished`,`sortOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `support_faqs`
--

LOCK TABLES `support_faqs` WRITE;
/*!40000 ALTER TABLE `support_faqs` DISABLE KEYS */;
INSERT INTO `support_faqs` VALUES ('cmxwyrknv0023z3pk191iopx2','How do I switch between English and Tamil?','ஆங்கிலம் மற்றும் தமிழ் மொழிகளுக்கு இடையே எவ்வாறு மாறுவது?','Open Settings from your navigation menu and select English or Tamil under Language.','அமைப்புகள் (Settings) பகுதிக்குச் சென்று மொழி (Language) என்பதன் கீழ் தமிழ் அல்லது ஆங்கிலத்தைத் தேர்ந்தெடுக்கவும்.',1,1,'2026-12-21 07:38:58.267','2026-12-21 07:38:58.267'),('cmxwyrknv0024z3pko8gsg916','How do I download PDFs for offline study?','இணையம் இல்லாமல் படிக்க PDF கோப்புகளை எவ்வாறு பதிவிறக்குவது?','Open any Mathematics or Science material and tap Download PDF to save it securely inside the app.','கணிதம் அல்லது விஞ்ஞானப் பாடங்களில் உள்ள PDF பதிவிறக்க பொத்தானை அழுத்தவும்.',2,1,'2026-12-21 07:38:58.267','2026-12-21 07:38:58.267');
/*!40000 ALTER TABLE `support_faqs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `support_tickets`
--

DROP TABLE IF EXISTS `support_tickets`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `support_tickets` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subject` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('OPEN','IN_PROGRESS','RESOLVED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OPEN',
  `adminReply` text COLLATE utf8mb4_unicode_ci,
  `repliedByAdminId` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `repliedAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `support_tickets_userId_status_idx` (`userId`,`status`),
  KEY `support_tickets_repliedByAdminId_fkey` (`repliedByAdminId`),
  CONSTRAINT `support_tickets_repliedByAdminId_fkey` FOREIGN KEY (`repliedByAdminId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `support_tickets_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `support_tickets`
--

LOCK TABLES `support_tickets` WRITE;
/*!40000 ALTER TABLE `support_tickets` DISABLE KEYS */;
/*!40000 ALTER TABLE `support_tickets` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `teacher_assignments`
--

DROP TABLE IF EXISTS `teacher_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `teacher_assignments` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `assignedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `teacher_assignments_teacherId_gradeId_subjectId_key` (`teacherId`,`gradeId`,`subjectId`),
  KEY `teacher_assignments_gradeId_subjectId_idx` (`gradeId`,`subjectId`),
  KEY `teacher_assignments_subjectId_fkey` (`subjectId`),
  CONSTRAINT `teacher_assignments_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `teacher_assignments_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `teacher_assignments_teacherId_fkey` FOREIGN KEY (`teacherId`) REFERENCES `teachers` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `teacher_assignments`
--

LOCK TABLES `teacher_assignments` WRITE;
/*!40000 ALTER TABLE `teacher_assignments` DISABLE KEYS */;
INSERT INTO `teacher_assignments` VALUES ('cmxwyrkmk001jz3pkzupvxwko','cmxwyrkme001hz3pkt08955uy','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','2026-12-21 07:38:58.220'),('cmxwyrkmn001lz3pkcpvmfsal','cmxwyrkme001hz3pkt08955uy','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkkr000dz3pko0p356tw','2026-12-21 07:38:58.224');
/*!40000 ALTER TABLE `teacher_assignments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `teachers`
--

DROP TABLE IF EXISTS `teachers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `teachers` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `userId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `employeeNumber` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `qualification` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bioEn` text COLLATE utf8mb4_unicode_ci,
  `bioTa` text COLLATE utf8mb4_unicode_ci,
  `joinedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `teachers_userId_key` (`userId`),
  UNIQUE KEY `teachers_employeeNumber_key` (`employeeNumber`),
  CONSTRAINT `teachers_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `teachers`
--

LOCK TABLES `teachers` WRITE;
/*!40000 ALTER TABLE `teachers` DISABLE KEYS */;
INSERT INTO `teachers` VALUES ('cmxwyrkme001hz3pkt08955uy','cmxwyrkme001gz3pktspf4dts','TCH-001','B.Sc. in Mathematics & Science Education','Senior Mathematics & Science Educator','சிரேஷ்ட கணிதம் மற்றும் விஞ்ஞான ஆசிரியர்','2026-12-21 07:38:58.214','2026-12-21 07:38:58.214','2026-12-21 07:38:58.214');
/*!40000 ALTER TABLE `teachers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `timetable_entries`
--

DROP TABLE IF EXISTS `timetable_entries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_entries` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `teacherId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dayOfWeek` enum('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY') COLLATE utf8mb4_unicode_ci NOT NULL,
  `startTime` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL,
  `endTime` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL,
  `room` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_entries_gradeId_dayOfWeek_idx` (`gradeId`,`dayOfWeek`),
  KEY `timetable_entries_teacherId_dayOfWeek_idx` (`teacherId`,`dayOfWeek`),
  KEY `timetable_entries_subjectId_fkey` (`subjectId`),
  CONSTRAINT `timetable_entries_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `timetable_entries_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `timetable_entries_teacherId_fkey` FOREIGN KEY (`teacherId`) REFERENCES `teachers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `timetable_entries`
--

LOCK TABLES `timetable_entries` WRITE;
/*!40000 ALTER TABLE `timetable_entries` DISABLE KEYS */;
/*!40000 ALTER TABLE `timetable_entries` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `topics`
--

DROP TABLE IF EXISTS `topics`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `topics` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gradeId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `subjectId` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleEn` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `titleTa` varchar(220) COLLATE utf8mb4_unicode_ci NOT NULL,
  `descriptionEn` text COLLATE utf8mb4_unicode_ci,
  `descriptionTa` text COLLATE utf8mb4_unicode_ci,
  `sortOrder` int NOT NULL DEFAULT '0',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `topics_gradeId_subjectId_sortOrder_idx` (`gradeId`,`subjectId`,`sortOrder`),
  KEY `topics_subjectId_fkey` (`subjectId`),
  CONSTRAINT `topics_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `topics_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `topics`
--

LOCK TABLES `topics` WRITE;
/*!40000 ALTER TABLE `topics` DISABLE KEYS */;
INSERT INTO `topics` VALUES ('cmxwyrkmw001qz3pkwwwm86u2','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkko000cz3pk8vme01iu','Quadratic Equations & Graphs','இருபடிச் சமன்பாடுகளும் வரைபுகளும்','Factorization, completing the square, and formula methods.','காரணிப்படுத்தல், வர்க்கப்பூர்த்தி மற்றும் சூத்திர முறைகள்.',1,1,'2026-12-21 07:38:58.233','2026-12-21 07:38:58.233'),('cmxwyrkmz001sz3pk4lsbnfjb','cmxwyrkkg0009z3pk5ra0pbyz','cmxwyrkkr000dz3pko0p356tw','Chemical Basis of Life','உயிரின் இரசாயன அடிப்படை','Carbohydrates, proteins, lipids, and nucleic acids.','காபோவைதரேற்று, புரதம், இலிப்பிட்டு மற்றும் கரு அமிலங்கள்.',1,1,'2026-12-21 07:38:58.235','2026-12-21 07:38:58.235');
/*!40000 ALTER TABLE `topics` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `passwordHash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fullName` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `avatarKey` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `role` enum('STUDENT','TEACHER','ADMIN') COLLATE utf8mb4_unicode_ci NOT NULL,
  `preferredLanguage` enum('EN','TA') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'EN',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `failedLoginCount` int NOT NULL DEFAULT '0',
  `lockedUntil` datetime(3) DEFAULT NULL,
  `lastLoginAt` datetime(3) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_username_key` (`username`),
  UNIQUE KEY `users_email_key` (`email`),
  KEY `users_role_isActive_idx` (`role`,`isActive`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES ('cmxwyrkm8001ez3pkjttu9sal','admin','admin@selvaeducation.lk','$2b$12$qOFetSZ1qyRFy6C1GTQAs.sA/FmS9HJ4o6SHiP1aofnzgJrwZKh6e','Selva Administrator',NULL,NULL,'ADMIN','EN',1,0,NULL,'2026-12-21 11:20:13.051','2026-12-21 07:38:58.208','2026-12-21 11:20:13.063'),('cmxwyrkme001gz3pktspf4dts','teacher.selva','teacher@selvaeducation.lk','$2b$12$qOFetSZ1qyRFy6C1GTQAs.sA/FmS9HJ4o6SHiP1aofnzgJrwZKh6e','K. Selvakumar',NULL,NULL,'TEACHER','EN',1,0,NULL,NULL,'2026-12-21 07:38:58.214','2026-12-21 07:38:58.214'),('cmxwyrkmq001mz3pky22edvbi','student.arun','arun@selvaeducation.lk','$2b$12$qOFetSZ1qyRFy6C1GTQAs.sA/FmS9HJ4o6SHiP1aofnzgJrwZKh6e','Arun Prakash',NULL,NULL,'STUDENT','EN',1,0,NULL,'2026-12-21 11:18:02.027','2026-12-21 07:38:58.227','2026-12-21 11:18:02.033');
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping routines for database 'learnx'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-21 22:21:34
