import { estimateWinRate, type ForecastInput } from '../core/battleForecast'

self.onmessage = (event: MessageEvent<ForecastInput>) => self.postMessage(estimateWinRate(event.data))
