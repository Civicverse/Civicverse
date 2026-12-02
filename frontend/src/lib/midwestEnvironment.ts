export type MidwestSeason = 'winter' | 'spring' | 'summer' | 'autumn';
export type MidwestWeatherCondition =
  | 'clear'
  | 'partly-cloudy'
  | 'overcast'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'fog';

export interface MidwestEnvironment {
  hour: number;
  timeLabel: string;
  season: MidwestSeason;
  weather: MidwestWeatherCondition;
  weatherLabel: string;
  temperatureC: number;
  daylight: number;
  twilight: number;
  cloudCover: number;
  wetness: number;
  holidaySeason: boolean;
}

const GAME_DAY_MILLISECONDS = 20 * 60 * 1000;
const WEATHER_WINDOW_MILLISECONDS = 10 * 60 * 1000;
const IS_DEVELOPMENT = typeof import.meta.env !== 'undefined' && import.meta.env.DEV;
const FORCE_DAYTIME =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('civicverseDay') === '1';

const centralDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric'
});

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

function getSeason(month: number): MidwestSeason {
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

function getWeather(season: MidwestSeason, timestamp: number): MidwestWeatherCondition {
  const weights: Record<MidwestSeason, Array<[MidwestWeatherCondition, number]>> = {
    winter: [
      ['clear', 0.16], ['partly-cloudy', 0.18], ['overcast', 0.22],
      ['snow', 0.30], ['fog', 0.08], ['rain', 0.06]
    ],
    spring: [
      ['clear', 0.12], ['partly-cloudy', 0.22], ['overcast', 0.18],
      ['rain', 0.20], ['thunderstorm', 0.16], ['fog', 0.08], ['snow', 0.04]
    ],
    summer: [
      ['clear', 0.20], ['partly-cloudy', 0.28], ['overcast', 0.16],
      ['rain', 0.14], ['thunderstorm', 0.16], ['fog', 0.06]
    ],
    autumn: [
      ['clear', 0.22], ['partly-cloudy', 0.25], ['overcast', 0.20],
      ['rain', 0.14], ['fog', 0.09], ['snow', 0.10]
    ]
  };
  const window = Math.floor(timestamp / WEATHER_WINDOW_MILLISECONDS);
  const random = Math.abs(Math.sin(window * 127.1 + season.length * 311.7) * 43758.5453) % 1;
  const distribution = weights[season];
  let threshold = random;
  for (const [condition, weight] of distribution) {
    threshold -= weight;
    if (threshold <= 0) return condition;
  }
  return distribution[distribution.length - 1][0];
}

const weatherLabels: Record<MidwestWeatherCondition, string> = {
  clear: 'Clear',
  'partly-cloudy': 'Partly cloudy',
  overcast: 'Overcast',
  rain: 'Rain',
  thunderstorm: 'Thunderstorm',
  snow: 'Snow',
  fog: 'Fog'
};

export function getMidwestEnvironment(timestamp = Date.now()): MidwestEnvironment {
  const dateParts = centralDateFormatter.formatToParts(new Date(timestamp));
  const month = Number(dateParts.find(part => part.type === 'month')?.value);
  const day = Number(dateParts.find(part => part.type === 'day')?.value);
  const season = getSeason(month);
  const weather = FORCE_DAYTIME ? 'clear' : getWeather(season, timestamp);
  const dayPhase = IS_DEVELOPMENT || FORCE_DAYTIME
    ? GAME_DAY_MILLISECONDS / 2
    : ((timestamp % GAME_DAY_MILLISECONDS) + GAME_DAY_MILLISECONDS) % GAME_DAY_MILLISECONDS;
  const hour = (dayPhase / GAME_DAY_MILLISECONDS) * 24;
  const seasonalDaylight = {
    winter: { sunrise: 7.5, sunset: 16.5 },
    spring: { sunrise: 6.2, sunset: 19.3 },
    summer: { sunrise: 5.2, sunset: 20.7 },
    autumn: { sunrise: 7.0, sunset: 18.4 }
  }[season];
  const daylight = smoothstep(
    seasonalDaylight.sunrise - 0.7,
    seasonalDaylight.sunrise + 0.8,
    hour
  ) * (1 - smoothstep(
    seasonalDaylight.sunset - 0.8,
    seasonalDaylight.sunset + 0.7,
    hour
  ));
  const sunriseGlow = smoothstep(
    seasonalDaylight.sunrise - 1.2,
    seasonalDaylight.sunrise,
    hour
  ) * (1 - smoothstep(
    seasonalDaylight.sunrise + 0.8,
    seasonalDaylight.sunrise + 1.8,
    hour
  ));
  const sunsetGlow = smoothstep(
    seasonalDaylight.sunset - 1.8,
    seasonalDaylight.sunset - 0.8,
    hour
  ) * (1 - smoothstep(
    seasonalDaylight.sunset,
    seasonalDaylight.sunset + 1.2,
    hour
  ));
  const seasonTemperature = {
    winter: -3,
    spring: 12,
    summer: 24,
    autumn: 11
  }[season];
  const diurnalTemperature = Math.sin(((hour - 6) / 24) * Math.PI * 2) * 5;
  const weatherTemperatureAdjustment =
    weather === 'snow' ? -3 :
    weather === 'rain' || weather === 'thunderstorm' ? -2 :
    weather === 'clear' ? 2 : 0;
  const temperatureC = Math.round(seasonTemperature + diurnalTemperature + weatherTemperatureAdjustment);
  const cloudCover =
    weather === 'clear' ? 0.08 :
    weather === 'partly-cloudy' ? 0.38 :
    weather === 'overcast' ? 0.82 :
    weather === 'fog' ? 0.72 : 0.9;
  const wetness =
    weather === 'rain' || weather === 'thunderstorm' ? 1 :
    weather === 'snow' ? 0.45 : 0;
  const hour12 = Math.floor(hour) % 12 || 12;
  const minute = Math.floor((hour % 1) * 60);
  const period = hour < 12 ? 'AM' : 'PM';

  return {
    hour,
    timeLabel: `${hour12}:${String(minute).padStart(2, '0')} ${period}`,
    season,
    weather,
    weatherLabel: weatherLabels[weather],
    temperatureC,
    daylight,
    twilight: Math.max(sunriseGlow, sunsetGlow),
    cloudCover,
    wetness,
    holidaySeason: (month === 12 && day >= 1) || (month === 1 && day <= 7)
  };
}
