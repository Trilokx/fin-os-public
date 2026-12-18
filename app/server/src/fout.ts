/** Een fout die de gebruiker mag zien, met de bijbehorende HTTP-status. */
export class HttpFout extends Error {
  constructor(
    readonly status: number,
    bericht: string,
  ) {
    super(bericht);
    this.name = 'HttpFout';
  }
}
