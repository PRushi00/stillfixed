// Entry point. manifest.yml refers to these by name:
//   index.handler        -> the resolver functions called by the screen
//   index.onIssueUpdated -> the trigger that runs when a ticket is updated
//   index.onIssueCreated -> the trigger that runs when a ticket is created (repeat detector)
//   index.onSchedule     -> the clock that runs every five minutes
//   index.rovo*          -> the Rovo agent's read-only actions (also the MCP tools)
export { handler } from './resolvers';
export { onIssueCreated, onIssueUpdated } from './trigger';
export { onSchedule } from './scheduler';
export { rovoMyQuestions, rovoStuckTickets, rovoTeamNumbers, rovoTicketHistory, rovoTicketStatus } from './rovo';
