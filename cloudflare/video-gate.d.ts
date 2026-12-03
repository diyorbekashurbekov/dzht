export interface Ticket {
  key: string;
  size: number;
  type: string;
  until: number;
}
export function readTicket(token: string, secret: string): Promise<Ticket | null>;
declare const gate: { fetch(req: Request, env: unknown): Promise<Response> };
export default gate;
