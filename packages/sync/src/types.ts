export type CrudOpKind = 'PUT' | 'PATCH' | 'DELETE';

/** One local write, as PowerSync queued it, ready to send to the API or to put in a sync file. */
export interface CrudOp {
  op: CrudOpKind;
  table: string;
  id: string;
  data?: Record<string, unknown>;
}
