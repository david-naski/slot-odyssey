/**
 * Connector — this game's engine connection. The transport, the round history
 * and the replay queue live in @naskistudios/slot-kit; here the game only names itself
 * and its response shapes.
 *
 * This game always talks to the deployed engine, also when served from
 * localhost (`?engine=<url>` still overrides, e.g. for a local engine).
 */
import { Connector as KitConnector, PROD_ENGINE_URL } from "@naskistudios/slot-kit";
import type { InitResponse, SpinResponse } from "./types";
import { guestPlayerId } from "./player";

const DEFAULT_GAME_ID = "odyssey";

export class Connector extends KitConnector<InitResponse, SpinResponse> {
  constructor() {
    super({ gameId: DEFAULT_GAME_ID, playerId: guestPlayerId(), localUrl: PROD_ENGINE_URL });
  }
}
