import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { RequireRole, SessionEndedRedirect } from './RouteGuards';
import { useAuth } from '../auth/AuthContext';
import { NotAvailablePage } from './pages/NotAvailablePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SignInPage } from './pages/SignInPage';
import { EventList } from '../pages/EventList';
import { EventDetail } from '../pages/EventDetail';
import { MyEvents } from '../pages/MyEvents';
import { History } from '../pages/History';
import { CreateEvent } from '../pages/organizer/CreateEvent';
import { EditEvent } from '../pages/organizer/EditEvent';
import { Dashboard as OrganizerDashboard } from '../pages/organizer/Dashboard';
import { AttendanceReport } from '../pages/organizer/AttendanceReport';
import { Summary } from '../pages/organizer/Summary';
import { Tournament } from '../pages/organizer/Tournament';
import { MyTournament } from '../pages/MyTournament';
import { Registrations } from '../pages/organizer/Registrations';
import { StoreProfile } from '../pages/organizer/StoreProfile';

export const AppRoutes: React.FC = () => {
  // #58: when another tab switched the account, remount the page so its data is loaded for the new account.
  const { accountChanges } = useAuth();
  return (
    <>
      <Routes key={accountChanges}>
        <Route path="/" element={<Navigate to="/events" replace />} />
        <Route path="/events" element={<EventList />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/login" element={<SignInPage />} />

        {/* Participant protected routes */}
        <Route
          path="/me/registrations"
          element={
            <RequireRole role="PARTICIPANT">
              <MyEvents />
            </RequireRole>
          }
        />
        <Route
          path="/me/registrations/:id/tournament"
          element={
            <RequireRole role="PARTICIPANT">
              <MyTournament />
            </RequireRole>
          }
        />
        <Route
          path="/me/history"
          element={
            <RequireRole role="PARTICIPANT">
              <History />
            </RequireRole>
          }
        />

        {/* Organizer protected routes */}
        <Route
          path="/organizer"
          element={
            <RequireRole role="ORGANIZER">
              <OrganizerDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/store"
          element={
            <RequireRole role="ORGANIZER">
              <StoreProfile />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/events/new"
          element={
            <RequireRole role="ORGANIZER">
              <CreateEvent />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/events/:id/edit"
          element={
            <RequireRole role="ORGANIZER">
              <EditEvent />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/events/:id/registrations"
          element={
            <RequireRole role="ORGANIZER">
              <Registrations />
            </RequireRole>
          }
        />

        <Route
          path="/organizer/events/:id/attendance"
          element={
            <RequireRole role="ORGANIZER">
              <AttendanceReport />
            </RequireRole>
          }
        />

        <Route
          path="/organizer/summary"
          element={
            <RequireRole role="ORGANIZER">
              <Summary />
            </RequireRole>
          }
        />

        <Route
          path="/organizer/events/:id/tournament"
          element={
            <RequireRole role="ORGANIZER">
              <Tournament />
            </RequireRole>
          }
        />

        {/* Fallback routes */}
        <Route path="/not-available" element={<NotAvailablePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {/* After <Routes>: its effect must run after a guard's <Navigate> so the sign-in page keeps the session-ended state. */}
      <SessionEndedRedirect />
    </>
  );
};
