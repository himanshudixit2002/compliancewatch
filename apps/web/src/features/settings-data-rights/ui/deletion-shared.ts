/**
 * What the app shell and the data rights page say while a deletion is open, shared with the
 * deletion dialog (a client component, which imports its own directory only): when it was asked
 * for and when it is due, both as IST dates, and whether it is overdue.
 */
export interface DeletionNotice {
  requestedOn: string;
  deadline: string;
  overdue: boolean;
}
