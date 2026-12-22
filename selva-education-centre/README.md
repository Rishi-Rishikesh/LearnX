# Selva Education Centre — Android Application & Backend API

Unified **Expo / React Native (TypeScript)** Android application and **Node.js + Express + TypeScript + Prisma + MySQL 8** backend for **Selva Education Centre**, serving **Students**, **Teachers**, and **Administrators** with English & Tamil bilingual support.

## Project Structure
- `docs/` — Architecture, RBAC Matrix, API Specification, Database Design, Design System, Project Tracker
- `backend/` — Express.js + Prisma REST API (`MySQL 8`)
- `mobile/` — Expo (React Native + TypeScript) Android client

## Backend Quick Start
```powershell
cd c:\Users\LENOVO\Downloads\LearnX\selva-education-centre\backend
Copy-Item .env.example .env
docker compose up -d          # Starts local MySQL 8.0
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

## Mobile Quick Start (Expo Go)
```powershell
cd c:\Users\LENOVO\Downloads\LearnX\selva-education-centre\mobile
npm install
npx expo start
```
1. Install **Expo Go** on your Android phone from Google Play Store.
2. Connect your PC and phone to the same Wi-Fi network and scan the QR code shown by `npx expo start`.
3. On the Login screen, tap **Server URL Settings** and set your PC's local IP (e.g. `http://192.168.1.10:4000/api/v1`).
