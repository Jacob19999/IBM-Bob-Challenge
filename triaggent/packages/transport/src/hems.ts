import type { LatLng } from "@triaggent/shared";
import { haversineNm } from "./air.js";

// HEMS service coverage radius-around-base approximations across all 50 states.
// Each base's effective scene-pickup radius is ~150 nm; light twin HEMS
// airframes have a practical single-leg ceiling of ~175 nm and a total
// no-refuel mission envelope (base -> scene -> receiving center) of ~280 nm
// with fuel reserve.
//
// Bases drawn from public service-area maps: REACH, Life Flight Network,
// MedCenter Air, Mercy Flight, Boston MedFlight, AirMed, Air Evac Lifeteam,
// PHI Air Medical, LifeMed Alaska, Hawaii Life Flight, etc.

export const HEMS_RADIUS_NM = 150;
export const HEMS_MAX_LEG_NM = 175;
export const HEMS_MAX_MISSION_NM = 280;

export interface HemsBase {
  id: string;
  name: string;
  operator: string;
  state: string;
  location: LatLng;
  radiusNm: number;
}

export const HEMS_BASES: HemsBase[] = [
  // Montana & Northern Rockies
  { id: "mt-bil", name: "Billings", operator: "HELP Flight", state: "MT", location: { lat: 45.8, lng: -108.5 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mt-msl", name: "Missoula", operator: "Life Flight Network", state: "MT", location: { lat: 46.87, lng: -113.99 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mt-bzn", name: "Bozeman", operator: "HELP Flight", state: "MT", location: { lat: 45.68, lng: -111.04 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mt-gtf", name: "Great Falls", operator: "Mercy Flight", state: "MT", location: { lat: 47.50, lng: -111.30 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mt-ggw", name: "Glasgow", operator: "Northeast MT Air Med", state: "MT", location: { lat: 48.21, lng: -106.62 }, radiusNm: HEMS_RADIUS_NM },

  // Texas (full statewide coverage)
  { id: "tx-dal", name: "Dallas", operator: "CareFlite", state: "TX", location: { lat: 32.81, lng: -96.84 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-hou", name: "Houston", operator: "Memorial Hermann Life Flight", state: "TX", location: { lat: 29.71, lng: -95.40 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-sat", name: "San Antonio", operator: "AirLIFE", state: "TX", location: { lat: 29.53, lng: -98.47 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-hrl", name: "Harlingen / Brownsville", operator: "Valley AirCare / PHI", state: "TX", location: { lat: 26.23, lng: -97.65 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-crp", name: "Corpus Christi", operator: "HALO-Flight", state: "TX", location: { lat: 27.77, lng: -97.50 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-aus", name: "Austin", operator: "STAR Flight", state: "TX", location: { lat: 30.20, lng: -97.67 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-elp", name: "El Paso", operator: "AirCare / Native Air", state: "TX", location: { lat: 31.81, lng: -106.38 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-lbb", name: "Lubbock", operator: "AeroCare", state: "TX", location: { lat: 33.66, lng: -101.82 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-ama", name: "Amarillo", operator: "LIFESTAR", state: "TX", location: { lat: 35.22, lng: -101.71 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-maf", name: "Midland / Odessa", operator: "AeroCare", state: "TX", location: { lat: 31.94, lng: -102.20 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tx-tyr", name: "Tyler", operator: "UT Health East Texas AIR 1", state: "TX", location: { lat: 32.35, lng: -95.40 }, radiusNm: HEMS_RADIUS_NM },

  // Southwest & Mountain West
  { id: "az-phx", name: "Phoenix", operator: "Native Air / PHI", state: "AZ", location: { lat: 33.43, lng: -112.01 }, radiusNm: HEMS_RADIUS_NM },
  { id: "az-tus", name: "Tucson", operator: "LifeNet Arizona", state: "AZ", location: { lat: 32.12, lng: -110.94 }, radiusNm: HEMS_RADIUS_NM },
  { id: "az-flg", name: "Flagstaff", operator: "Guardian Air", state: "AZ", location: { lat: 35.14, lng: -111.67 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nm-abq", name: "Albuquerque", operator: "PHI Air Medical", state: "NM", location: { lat: 35.04, lng: -106.61 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nm-row", name: "Roswell", operator: "Native Air NM", state: "NM", location: { lat: 33.30, lng: -104.53 }, radiusNm: HEMS_RADIUS_NM },
  { id: "co-den", name: "Denver", operator: "Flight For Life Colorado", state: "CO", location: { lat: 39.74, lng: -104.99 }, radiusNm: HEMS_RADIUS_NM },
  { id: "co-gjt", name: "Grand Junction", operator: "CareFlight of the Rockies", state: "CO", location: { lat: 39.12, lng: -108.53 }, radiusNm: HEMS_RADIUS_NM },
  { id: "co-cos", name: "Colorado Springs / Pueblo", operator: "Memorial Star", state: "CO", location: { lat: 38.81, lng: -104.70 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ut-slc", name: "Salt Lake City", operator: "AirMed Intl", state: "UT", location: { lat: 40.77, lng: -111.83 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ut-sgu", name: "St. George", operator: "Life Flight Utah", state: "UT", location: { lat: 37.03, lng: -113.51 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nv-las", name: "Las Vegas", operator: "Mercy Air", state: "NV", location: { lat: 36.08, lng: -115.15 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nv-rno", name: "Reno", operator: "Care Flight", state: "NV", location: { lat: 39.50, lng: -119.77 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nv-eko", name: "Elko", operator: "REACH / MedX AirOne", state: "NV", location: { lat: 40.82, lng: -115.79 }, radiusNm: HEMS_RADIUS_NM },
  { id: "id-boi", name: "Boise", operator: "Life Flight Network", state: "ID", location: { lat: 43.56, lng: -116.22 }, radiusNm: HEMS_RADIUS_NM },
  { id: "id-ida", name: "Idaho Falls", operator: "Air Idaho Rescue", state: "ID", location: { lat: 43.51, lng: -112.07 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wy-cpr", name: "Casper", operator: "Wyoming Life Flight", state: "WY", location: { lat: 42.91, lng: -106.46 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wy-cys", name: "Cheyenne", operator: "AirLife Denver / Cheyenne", state: "WY", location: { lat: 41.15, lng: -104.81 }, radiusNm: HEMS_RADIUS_NM },

  // West Coast, Alaska & Hawaii
  { id: "ca-sac", name: "Sacramento", operator: "REACH", state: "CA", location: { lat: 38.55, lng: -121.45 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ca-lax", name: "Los Angeles", operator: "Mercy Air", state: "CA", location: { lat: 34.05, lng: -118.24 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ca-sd", name: "San Diego", operator: "Mercy Air", state: "CA", location: { lat: 32.72, lng: -117.16 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ca-fat", name: "Fresno", operator: "SkyLife Air Ambulance", state: "CA", location: { lat: 36.78, lng: -119.72 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ca-rdd", name: "Redding", operator: "REACH / PHI", state: "CA", location: { lat: 40.51, lng: -122.29 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ca-sfo", name: "San Francisco Bay", operator: "Stanford Life Flight / CALSTAR", state: "CA", location: { lat: 37.62, lng: -122.38 }, radiusNm: HEMS_RADIUS_NM },
  { id: "or-pdx", name: "Portland", operator: "Life Flight Network", state: "OR", location: { lat: 45.59, lng: -122.60 }, radiusNm: HEMS_RADIUS_NM },
  { id: "or-mfr", name: "Medford", operator: "Mercy Flights", state: "OR", location: { lat: 42.37, lng: -122.87 }, radiusNm: HEMS_RADIUS_NM },
  { id: "or-rdm", name: "Bend / Redmond", operator: "AirLink CCT", state: "OR", location: { lat: 44.25, lng: -121.15 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wa-sea", name: "Seattle", operator: "Airlift NW", state: "WA", location: { lat: 47.61, lng: -122.32 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wa-geg", name: "Spokane", operator: "Life Flight Network", state: "WA", location: { lat: 47.62, lng: -117.53 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ak-anc", name: "Anchorage", operator: "LifeMed Alaska", state: "AK", location: { lat: 61.17, lng: -149.99 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ak-fai", name: "Fairbanks", operator: "LifeMed Alaska", state: "AK", location: { lat: 64.82, lng: -147.86 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ak-jnu", name: "Juneau", operator: "Airlift NW / Guardian Flight", state: "AK", location: { lat: 58.35, lng: -134.58 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ak-bet", name: "Bethel", operator: "LifeMed Alaska", state: "AK", location: { lat: 60.78, lng: -161.84 }, radiusNm: HEMS_RADIUS_NM },
  { id: "hi-hnl", name: "Honolulu", operator: "Hawaii Life Flight", state: "HI", location: { lat: 21.32, lng: -157.92 }, radiusNm: HEMS_RADIUS_NM },
  { id: "hi-ogg", name: "Kahului / Maui", operator: "Hawaii Life Flight", state: "HI", location: { lat: 20.90, lng: -156.43 }, radiusNm: HEMS_RADIUS_NM },
  { id: "hi-koa", name: "Kona / Big Island", operator: "Hawaii Life Flight", state: "HI", location: { lat: 19.74, lng: -156.05 }, radiusNm: HEMS_RADIUS_NM },

  // Plains & Midwest
  { id: "nd-bis", name: "Bismarck", operator: "Sanford AirMed", state: "ND", location: { lat: 46.77, lng: -100.75 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nd-far", name: "Fargo", operator: "Sanford AirMed", state: "ND", location: { lat: 46.92, lng: -96.82 }, radiusNm: HEMS_RADIUS_NM },
  { id: "sd-rap", name: "Rapid City", operator: "Black Hills Life Flight", state: "SD", location: { lat: 44.05, lng: -103.06 }, radiusNm: HEMS_RADIUS_NM },
  { id: "sd-fsd", name: "Sioux Falls", operator: "Avera Careflight / Sanford", state: "SD", location: { lat: 43.58, lng: -96.74 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ne-oma", name: "Omaha", operator: "LifeNet Heartland", state: "NE", location: { lat: 41.30, lng: -95.89 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ne-lbf", name: "North Platte", operator: "AirCare Nebraska", state: "NE", location: { lat: 41.13, lng: -100.68 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ks-ict", name: "Wichita", operator: "EagleMed", state: "KS", location: { lat: 37.65, lng: -97.43 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mo-mci", name: "Kansas City", operator: "LifeFlight Eagle", state: "MO", location: { lat: 39.30, lng: -94.71 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mo-stl", name: "St. Louis", operator: "ARCH Air Medical", state: "MO", location: { lat: 38.75, lng: -90.37 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mo-sgf", name: "Springfield", operator: "Mercy Life Line", state: "MO", location: { lat: 37.25, lng: -93.39 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ia-dsm", name: "Des Moines", operator: "MercyOne Air Med", state: "IA", location: { lat: 41.53, lng: -93.66 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mn-msp", name: "Minneapolis", operator: "Life Link III", state: "MN", location: { lat: 44.98, lng: -93.27 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mn-dlh", name: "Duluth", operator: "Life Link III", state: "MN", location: { lat: 46.84, lng: -92.19 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mn-rst", name: "Rochester", operator: "Mayo One", state: "MN", location: { lat: 43.91, lng: -92.50 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ok-okc", name: "Oklahoma City", operator: "MediFlight", state: "OK", location: { lat: 35.39, lng: -97.60 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ok-tul", name: "Tulsa", operator: "Tulsa Life Flight", state: "OK", location: { lat: 36.20, lng: -95.89 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ar-lit", name: "Little Rock", operator: "MedFlight Arkansas", state: "AR", location: { lat: 34.73, lng: -92.22 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wi-grb", name: "Green Bay", operator: "Eagle III (Aurora BayCare)", state: "WI", location: { lat: 44.51, lng: -88.02 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wi-mke", name: "Milwaukee", operator: "Flight For Life", state: "WI", location: { lat: 43.04, lng: -87.91 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wi-msn", name: "Madison", operator: "UW Med Flight", state: "WI", location: { lat: 43.07, lng: -89.40 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wi-mfi", name: "Marshfield", operator: "Spirit Medical Transportation", state: "WI", location: { lat: 44.67, lng: -90.17 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mi-mqt", name: "Marquette", operator: "UP Health System", state: "MI", location: { lat: 46.54, lng: -87.39 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mi-grr", name: "Grand Rapids", operator: "Aero Med (Spectrum)", state: "MI", location: { lat: 42.97, lng: -85.67 }, radiusNm: HEMS_RADIUS_NM },
  { id: "mi-dtw", name: "Detroit", operator: "Survival Flight (U-M)", state: "MI", location: { lat: 42.33, lng: -83.05 }, radiusNm: HEMS_RADIUS_NM },
  { id: "il-chi", name: "Chicago", operator: "UChicago Aeromedical", state: "IL", location: { lat: 41.79, lng: -87.60 }, radiusNm: HEMS_RADIUS_NM },
  { id: "in-ind", name: "Indianapolis", operator: "Lifeline (IU Health)", state: "IN", location: { lat: 39.77, lng: -86.16 }, radiusNm: HEMS_RADIUS_NM },
  { id: "oh-cle", name: "Cleveland", operator: "Metro Life Flight", state: "OH", location: { lat: 41.50, lng: -81.68 }, radiusNm: HEMS_RADIUS_NM },
  { id: "oh-cvg", name: "Cincinnati", operator: "Air Care (UC)", state: "OH", location: { lat: 39.14, lng: -84.51 }, radiusNm: HEMS_RADIUS_NM },

  // South & Southeast
  { id: "fl-mia", name: "Miami", operator: "Miami-Dade Air Rescue / Trauma Hawk", state: "FL", location: { lat: 25.80, lng: -80.29 }, radiusNm: HEMS_RADIUS_NM },
  { id: "fl-tpa", name: "Tampa", operator: "Bayflite", state: "FL", location: { lat: 27.98, lng: -82.53 }, radiusNm: HEMS_RADIUS_NM },
  { id: "fl-mco", name: "Orlando", operator: "Air Care Team (Orlando Health)", state: "FL", location: { lat: 28.43, lng: -81.31 }, radiusNm: HEMS_RADIUS_NM },
  { id: "fl-jax", name: "Jacksonville", operator: "TraumaOne (UF Health)", state: "FL", location: { lat: 30.49, lng: -81.69 }, radiusNm: HEMS_RADIUS_NM },
  { id: "fl-tlh", name: "Tallahassee / Pensacola", operator: "ShandsCair / AirHeart", state: "FL", location: { lat: 30.40, lng: -84.35 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ga-atl", name: "Atlanta", operator: "AirLife Georgia", state: "GA", location: { lat: 33.64, lng: -84.43 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ga-sav", name: "Savannah", operator: "LifeStar Georgia", state: "GA", location: { lat: 32.13, lng: -81.20 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ga-mcn", name: "Macon", operator: "Air Evac Lifeteam", state: "GA", location: { lat: 32.69, lng: -83.65 }, radiusNm: HEMS_RADIUS_NM },
  { id: "al-bhm", name: "Birmingham", operator: "LifeSaver", state: "AL", location: { lat: 33.56, lng: -86.75 }, radiusNm: HEMS_RADIUS_NM },
  { id: "al-mob", name: "Mobile", operator: "LifeSaver", state: "AL", location: { lat: 30.69, lng: -88.10 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ms-jan", name: "Jackson", operator: "AirCare", state: "MS", location: { lat: 32.33, lng: -90.17 }, radiusNm: HEMS_RADIUS_NM },
  { id: "la-nola", name: "New Orleans", operator: "Acadian Air Med", state: "LA", location: { lat: 29.96, lng: -90.08 }, radiusNm: HEMS_RADIUS_NM },
  { id: "la-shv", name: "Shreveport", operator: "Life Air Rescue", state: "LA", location: { lat: 32.45, lng: -93.83 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tn-mem", name: "Memphis", operator: "Hospital Wing", state: "TN", location: { lat: 35.04, lng: -89.98 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tn-bna", name: "Nashville", operator: "Vanderbilt LifeFlight", state: "TN", location: { lat: 36.12, lng: -86.68 }, radiusNm: HEMS_RADIUS_NM },
  { id: "tn-tys", name: "Knoxville", operator: "UT Lifestar", state: "TN", location: { lat: 35.81, lng: -83.99 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ky-sdf", name: "Louisville", operator: "STATFlight", state: "KY", location: { lat: 38.17, lng: -85.74 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ky-lex", name: "Lexington", operator: "PHI / UK HealthCare", state: "KY", location: { lat: 38.04, lng: -84.61 }, radiusNm: HEMS_RADIUS_NM },
  { id: "wv-crw", name: "Charleston", operator: "HealthNet Aeromedical", state: "WV", location: { lat: 38.37, lng: -81.59 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nc-clt", name: "Charlotte", operator: "MedCenter Air", state: "NC", location: { lat: 35.21, lng: -80.94 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nc-rdu", name: "Raleigh / Durham", operator: "Duke Life Flight / Carolina Air Care", state: "NC", location: { lat: 35.88, lng: -78.79 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nc-avl", name: "Asheville", operator: "MAMA (Mission Health)", state: "NC", location: { lat: 35.44, lng: -82.54 }, radiusNm: HEMS_RADIUS_NM },
  { id: "sc-cae", name: "Columbia", operator: "Med-Trans / LifeNet SC", state: "SC", location: { lat: 33.94, lng: -81.12 }, radiusNm: HEMS_RADIUS_NM },
  { id: "sc-chs", name: "Charleston", operator: "MEDUCARE (MUSC)", state: "SC", location: { lat: 32.90, lng: -80.04 }, radiusNm: HEMS_RADIUS_NM },
  { id: "va-ric", name: "Richmond", operator: "VCU LifeEvac", state: "VA", location: { lat: 37.51, lng: -77.32 }, radiusNm: HEMS_RADIUS_NM },
  { id: "va-roa", name: "Roanoke", operator: "Carilion Life-Guard", state: "VA", location: { lat: 37.33, lng: -79.98 }, radiusNm: HEMS_RADIUS_NM },
  { id: "va-orf", name: "Norfolk", operator: "Nightingale Regional Air", state: "VA", location: { lat: 36.89, lng: -76.20 }, radiusNm: HEMS_RADIUS_NM },

  // Mid-Atlantic & Northeast
  { id: "md-bwi", name: "Baltimore / DC", operator: "MSP Aviation / MedSTAR", state: "MD", location: { lat: 39.18, lng: -76.67 }, radiusNm: HEMS_RADIUS_NM },
  { id: "de-ilg", name: "Wilmington", operator: "LifeNet Delaware / DSP", state: "DE", location: { lat: 39.68, lng: -75.61 }, radiusNm: HEMS_RADIUS_NM },
  { id: "pa-phl", name: "Philadelphia", operator: "PennSTAR", state: "PA", location: { lat: 39.87, lng: -75.24 }, radiusNm: HEMS_RADIUS_NM },
  { id: "pa-pit", name: "Pittsburgh", operator: "STAT MedEvac", state: "PA", location: { lat: 40.49, lng: -80.23 }, radiusNm: HEMS_RADIUS_NM },
  { id: "pa-ipt", name: "Danville / Williamsport", operator: "Geisinger Life Flight", state: "PA", location: { lat: 41.24, lng: -76.92 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nj-ewr", name: "Newark", operator: "NorthSTAR / Hackensack AirMed", state: "NJ", location: { lat: 40.69, lng: -74.17 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ny-nyc", name: "New York City", operator: "NYC Med Evac", state: "NY", location: { lat: 40.77, lng: -73.97 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ny-syr", name: "Syracuse", operator: "Mercy Flight Central", state: "NY", location: { lat: 43.04, lng: -76.14 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ny-buf", name: "Buffalo", operator: "Mercy Flight WNY", state: "NY", location: { lat: 42.94, lng: -78.73 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ct-bdl", name: "Hartford", operator: "LIFE STAR", state: "CT", location: { lat: 41.94, lng: -72.68 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ri-pvd", name: "Providence", operator: "Boston MedFlight / RI MedEvac", state: "RI", location: { lat: 41.72, lng: -71.43 }, radiusNm: HEMS_RADIUS_NM },
  { id: "ma-bos", name: "Boston", operator: "Boston MedFlight", state: "MA", location: { lat: 42.36, lng: -71.06 }, radiusNm: HEMS_RADIUS_NM },
  { id: "vt-btv", name: "Burlington", operator: "DHART / UVM Medical", state: "VT", location: { lat: 44.47, lng: -73.15 }, radiusNm: HEMS_RADIUS_NM },
  { id: "nh-leb", name: "Lebanon / Hanover", operator: "DHART (Dartmouth-Hitchcock)", state: "NH", location: { lat: 43.63, lng: -72.30 }, radiusNm: HEMS_RADIUS_NM },
  { id: "me-pwm", name: "Portland", operator: "LifeFlight of Maine", state: "ME", location: { lat: 43.65, lng: -70.28 }, radiusNm: HEMS_RADIUS_NM },
  { id: "me-bgr", name: "Bangor", operator: "LifeFlight of Maine", state: "ME", location: { lat: 44.80, lng: -68.77 }, radiusNm: HEMS_RADIUS_NM },
];

/**
 * Returns the nearest HEMS base whose coverage radius includes the scene,
 * along with its great-circle distance in nautical miles.
 */
export function coveringBaseWithDistance(
  scene: LatLng,
): { base: HemsBase; distanceNm: number } | null {
  let best: { base: HemsBase; distanceNm: number } | null = null;
  for (const base of HEMS_BASES) {
    const d = haversineNm(scene, base.location);
    if (d <= base.radiusNm && (!best || d < best.distanceNm)) {
      best = { base, distanceNm: d };
    }
  }
  return best;
}

/**
 * Returns the nearest HEMS base whose coverage radius includes the scene.
 * Null if no base can reach.
 */
export function coveringBase(scene: LatLng): HemsBase | null {
  return coveringBaseWithDistance(scene)?.base ?? null;
}
