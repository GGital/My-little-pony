/**
 * The Sprint 1 route table (SDS §6.3), used by TEST-SR2-03 to call every route with GET.
 * Each Issue that adds an endpoint adds its row here in the same PR; I-12 checks that all twelve are listed.
 */
export type RouteRow = { id: string; method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string }

export const SPRINT1_ROUTES: RouteRow[] = [
  { id: 'E-01', method: 'POST', path: '/api/auth/login' },
  { id: 'E-02', method: 'POST', path: '/api/auth/logout' },
  { id: 'E-03', method: 'GET', path: '/api/auth/me' },
  { id: 'E-04', method: 'GET', path: '/api/events' },
  { id: 'E-05', method: 'GET', path: '/api/events/1' },
  { id: 'E-06', method: 'POST', path: '/api/events' },
  { id: 'E-07', method: 'GET', path: '/api/organizer/events' },
  { id: 'E-08', method: 'GET', path: '/api/organizer/events/1/registrations' },
  { id: 'E-09', method: 'POST', path: '/api/events/1/registrations' },
  { id: 'E-10', method: 'GET', path: '/api/me/registrations' },
  { id: 'E-11', method: 'GET', path: '/api/me/registrations/1' },
  { id: 'E-12', method: 'GET', path: '/api/health' },
]

/** The Sprint 2 routes built so far (SDS §6.3). Each Sprint 2 Issue that adds an endpoint adds its row here. */
export const SPRINT2_ROUTES: RouteRow[] = [
  { id: 'E-13', method: 'PATCH', path: '/api/organizer/events/1' },
  { id: 'E-14', method: 'POST', path: '/api/organizer/events/1/publish' },
  { id: 'E-15', method: 'POST', path: '/api/organizer/events/1/cancel' },
  { id: 'E-16', method: 'POST', path: '/api/me/registrations/1/cancel' },
  { id: 'E-17', method: 'GET', path: '/api/organizer/events/1/changes' },
  { id: 'E-23', method: 'PATCH', path: '/api/organizer/store' },
]

/** The Sprint 3 routes built so far (SDS §6.3), in E-number order. Each Sprint 3 Issue that adds an endpoint adds its row here. */
export const SPRINT3_ROUTES: RouteRow[] = [
  { id: 'E-18', method: 'POST', path: '/api/organizer/registrations/1/check-in' },
  { id: 'E-19', method: 'DELETE', path: '/api/organizer/registrations/1/check-in' },
  { id: 'E-20', method: 'GET', path: '/api/organizer/events/1/attendance' },
  { id: 'E-22', method: 'GET', path: '/api/me/history' },
  { id: 'E-21', method: 'GET', path: '/api/organizer/summary?from=2026-11-01&to=2026-11-30' },
  { id: 'E-24', method: 'PUT', path: '/api/organizer/store/logo' },
  { id: 'E-25', method: 'PUT', path: '/api/organizer/events/1/banner' },
  { id: 'E-26', method: 'POST', path: '/api/organizer/events/1/tournament/start' },
  { id: 'E-27', method: 'POST', path: '/api/organizer/events/1/tournament/rounds' },
  { id: 'E-28', method: 'PUT', path: '/api/organizer/matches/1/result' },
  { id: 'E-29', method: 'POST', path: '/api/organizer/tournament-entries/1/drop' },
  { id: 'E-30', method: 'POST', path: '/api/organizer/events/1/tournament/finish' },
  { id: 'E-31', method: 'GET', path: '/api/organizer/events/1/tournament' },
  { id: 'E-32', method: 'GET', path: '/api/me/registrations/1/tournament' },
]

export const ALL_ROUTES: RouteRow[] = [...SPRINT1_ROUTES, ...SPRINT2_ROUTES, ...SPRINT3_ROUTES]
