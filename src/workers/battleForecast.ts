import type { PublicForecast } from '../core/opponentIntel'
import { estimateScoutRange } from '../core/scoutForecast'

self.onmessage = (event: MessageEvent<PublicForecast>) => self.postMessage(estimateScoutRange(event.data))
