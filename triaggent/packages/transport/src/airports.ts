import type { LatLng } from "@triaggent/shared";
import { haversineNm } from "./air.js";

/**
 * Nationwide US public airports with >= 4,500 ft paved, IFR-capable runways
 * suitable for fixed-wing air-ambulance turboprops (King Air 200 / Pilatus PC-12)
 * and light jets across all 50 states + DC.
 */
export const FIXED_WING_MAX_AIRPORT_NM = 75;

export interface MedicalAirport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  state: string;
  location: LatLng;
}

export const MEDICAL_AIRPORTS: MedicalAirport[] = [
  // Texas
  { iata: "BRO", icao: "KBRO", name: "Brownsville / South Padre Island Intl", city: "Brownsville", state: "TX", location: { lat: 25.907, lng: -97.426 } },
  { iata: "HRL", icao: "KHRL", name: "Valley Intl", city: "Harlingen", state: "TX", location: { lat: 26.228, lng: -97.654 } },
  { iata: "MFE", icao: "KMFE", name: "McAllen Miller Intl", city: "McAllen", state: "TX", location: { lat: 26.176, lng: -98.239 } },
  { iata: "CRP", icao: "KCRP", name: "Corpus Christi Intl", city: "Corpus Christi", state: "TX", location: { lat: 27.770, lng: -97.501 } },
  { iata: "LRD", icao: "KLRD", name: "Laredo Intl", city: "Laredo", state: "TX", location: { lat: 27.544, lng: -99.462 } },
  { iata: "DRT", icao: "KDRT", name: "Del Rio Intl", city: "Del Rio", state: "TX", location: { lat: 29.374, lng: -100.927 } },
  { iata: "SAT", icao: "KSAT", name: "San Antonio Intl", city: "San Antonio", state: "TX", location: { lat: 29.534, lng: -98.470 } },
  { iata: "AUS", icao: "KAUS", name: "Austin-Bergstrom Intl", city: "Austin", state: "TX", location: { lat: 30.194, lng: -97.670 } },
  { iata: "HOU", icao: "KHOU", name: "William P. Hobby", city: "Houston", state: "TX", location: { lat: 29.645, lng: -95.279 } },
  { iata: "IAH", icao: "KIAH", name: "George Bush Intercontinental", city: "Houston", state: "TX", location: { lat: 29.984, lng: -95.341 } },
  { iata: "GLS", icao: "KGLS", name: "Scholes Intl at Galveston", city: "Galveston", state: "TX", location: { lat: 29.265, lng: -94.860 } },
  { iata: "DAL", icao: "KDAL", name: "Dallas Love Field", city: "Dallas", state: "TX", location: { lat: 32.847, lng: -96.852 } },
  { iata: "DFW", icao: "KDFW", name: "Dallas/Fort Worth Intl", city: "Dallas-Fort Worth", state: "TX", location: { lat: 32.897, lng: -97.038 } },
  { iata: "ACT", icao: "KACT", name: "Waco Regional", city: "Waco", state: "TX", location: { lat: 31.611, lng: -97.231 } },
  { iata: "SJT", icao: "KSJT", name: "San Angelo Regional", city: "San Angelo", state: "TX", location: { lat: 31.358, lng: -100.496 } },
  { iata: "ABI", icao: "KABI", name: "Abilene Regional", city: "Abilene", state: "TX", location: { lat: 32.411, lng: -99.682 } },
  { iata: "TYR", icao: "KTYR", name: "Tyler Pounds Regional", city: "Tyler", state: "TX", location: { lat: 32.354, lng: -95.402 } },
  { iata: "ELP", icao: "KELP", name: "El Paso Intl", city: "El Paso", state: "TX", location: { lat: 31.807, lng: -106.378 } },
  { iata: "MAF", icao: "KMAF", name: "Midland Intl Air & Space Port", city: "Midland", state: "TX", location: { lat: 31.943, lng: -102.202 } },
  { iata: "LBB", icao: "KLBB", name: "Lubbock Preston Smith Intl", city: "Lubbock", state: "TX", location: { lat: 33.664, lng: -101.823 } },
  { iata: "AMA", icao: "KAMA", name: "Rick Husband Amarillo Intl", city: "Amarillo", state: "TX", location: { lat: 35.219, lng: -101.706 } },

  // Alabama, Arkansas, Louisiana, Mississippi
  { iata: "BHM", icao: "KBHM", name: "Birmingham-Shuttlesworth Intl", city: "Birmingham", state: "AL", location: { lat: 33.563, lng: -86.754 } },
  { iata: "MOB", icao: "KMOB", name: "Mobile Regional", city: "Mobile", state: "AL", location: { lat: 30.691, lng: -88.243 } },
  { iata: "HSV", icao: "KHSV", name: "Huntsville Intl", city: "Huntsville", state: "AL", location: { lat: 34.637, lng: -86.775 } },
  { iata: "MGM", icao: "KMGM", name: "Montgomery Regional", city: "Montgomery", state: "AL", location: { lat: 32.301, lng: -86.394 } },
  { iata: "LIT", icao: "KLIT", name: "Bill and Hillary Clinton National", city: "Little Rock", state: "AR", location: { lat: 34.729, lng: -92.224 } },
  { iata: "XNA", icao: "KXNA", name: "Northwest Arkansas National", city: "Bentonville", state: "AR", location: { lat: 36.282, lng: -94.307 } },
  { iata: "MSY", icao: "KMSY", name: "Louis Armstrong New Orleans Intl", city: "New Orleans", state: "LA", location: { lat: 29.993, lng: -90.258 } },
  { iata: "BTR", icao: "KBTR", name: "Baton Rouge Metropolitan", city: "Baton Rouge", state: "LA", location: { lat: 30.533, lng: -91.150 } },
  { iata: "SHV", icao: "KSHV", name: "Shreveport Regional", city: "Shreveport", state: "LA", location: { lat: 32.447, lng: -93.826 } },
  { iata: "LCH", icao: "KLCH", name: "Lake Charles Regional", city: "Lake Charles", state: "LA", location: { lat: 30.126, lng: -93.223 } },
  { iata: "JAN", icao: "KJAN", name: "Jackson-Medgar Wiley Evers Intl", city: "Jackson", state: "MS", location: { lat: 32.311, lng: -90.076 } },
  { iata: "GPT", icao: "KGPT", name: "Gulfport-Biloxi Intl", city: "Gulfport", state: "MS", location: { lat: 30.407, lng: -89.070 } },
  { iata: "TUP", icao: "KTUP", name: "Tupelo Regional", city: "Tupelo", state: "MS", location: { lat: 34.268, lng: -88.770 } },

  // Florida, Georgia, Carolinas, Virginia, Tennessee, Kentucky, West Virginia
  { iata: "MIA", icao: "KMIA", name: "Miami Intl", city: "Miami", state: "FL", location: { lat: 25.793, lng: -80.291 } },
  { iata: "EYW", icao: "KEYW", name: "Key West Intl", city: "Key West", state: "FL", location: { lat: 24.556, lng: -81.760 } },
  { iata: "TPA", icao: "KTPA", name: "Tampa Intl", city: "Tampa", state: "FL", location: { lat: 27.975, lng: -82.533 } },
  { iata: "RSW", icao: "KRSW", name: "Southwest Florida Intl", city: "Fort Myers", state: "FL", location: { lat: 26.536, lng: -81.755 } },
  { iata: "MCO", icao: "KMCO", name: "Orlando Intl", city: "Orlando", state: "FL", location: { lat: 28.429, lng: -81.309 } },
  { iata: "JAX", icao: "KJAX", name: "Jacksonville Intl", city: "Jacksonville", state: "FL", location: { lat: 30.494, lng: -81.688 } },
  { iata: "GNV", icao: "KGNV", name: "Gainesville Regional", city: "Gainesville", state: "FL", location: { lat: 29.690, lng: -82.272 } },
  { iata: "TLH", icao: "KTLH", name: "Tallahassee Intl", city: "Tallahassee", state: "FL", location: { lat: 30.397, lng: -84.350 } },
  { iata: "PNS", icao: "KPNS", name: "Pensacola Intl", city: "Pensacola", state: "FL", location: { lat: 30.473, lng: -87.187 } },
  { iata: "ATL", icao: "KATL", name: "Hartsfield-Jackson Atlanta Intl", city: "Atlanta", state: "GA", location: { lat: 33.637, lng: -84.428 } },
  { iata: "AGS", icao: "KAGS", name: "Augusta Regional", city: "Augusta", state: "GA", location: { lat: 33.370, lng: -81.965 } },
  { iata: "SAV", icao: "KSAV", name: "Savannah/Hilton Head Intl", city: "Savannah", state: "GA", location: { lat: 32.128, lng: -81.202 } },
  { iata: "MCN", icao: "KMCN", name: "Middle Georgia Regional", city: "Macon", state: "GA", location: { lat: 32.693, lng: -83.649 } },
  { iata: "ABY", icao: "KABY", name: "Southwest Georgia Regional", city: "Albany", state: "GA", location: { lat: 31.536, lng: -84.194 } },
  { iata: "CLT", icao: "KCLT", name: "Charlotte Douglas Intl", city: "Charlotte", state: "NC", location: { lat: 35.214, lng: -80.943 } },
  { iata: "RDU", icao: "KRDU", name: "Raleigh-Durham Intl", city: "Raleigh", state: "NC", location: { lat: 35.878, lng: -78.787 } },
  { iata: "GSO", icao: "KGSO", name: "Piedmont Triad Intl", city: "Greensboro", state: "NC", location: { lat: 36.098, lng: -79.937 } },
  { iata: "AVL", icao: "KAVL", name: "Asheville Regional", city: "Asheville", state: "NC", location: { lat: 35.436, lng: -82.542 } },
  { iata: "ILM", icao: "KILM", name: "Wilmington Intl", city: "Wilmington", state: "NC", location: { lat: 34.271, lng: -77.903 } },
  { iata: "PGV", icao: "KPGV", name: "Pitt-Greenville", city: "Greenville", state: "NC", location: { lat: 35.635, lng: -77.385 } },
  { iata: "CAE", icao: "KCAE", name: "Columbia Metropolitan", city: "Columbia", state: "SC", location: { lat: 33.939, lng: -81.120 } },
  { iata: "CHS", icao: "KCHS", name: "Charleston Intl", city: "Charleston", state: "SC", location: { lat: 32.899, lng: -80.041 } },
  { iata: "GSP", icao: "KGSP", name: "Greenville-Spartanburg Intl", city: "Greer", state: "SC", location: { lat: 34.896, lng: -82.219 } },
  { iata: "RIC", icao: "KRIC", name: "Richmond Intl", city: "Richmond", state: "VA", location: { lat: 37.505, lng: -77.320 } },
  { iata: "ORF", icao: "KORF", name: "Norfolk Intl", city: "Norfolk", state: "VA", location: { lat: 36.895, lng: -76.201 } },
  { iata: "ROA", icao: "KROA", name: "Roanoke-Blacksburg Regional", city: "Roanoke", state: "VA", location: { lat: 37.325, lng: -79.975 } },
  { iata: "CHO", icao: "KCHO", name: "Charlottesville-Albemarle", city: "Charlottesville", state: "VA", location: { lat: 38.139, lng: -78.453 } },
  { iata: "DCA", icao: "KDCA", name: "Ronald Reagan Washington National", city: "Washington", state: "DC", location: { lat: 38.852, lng: -77.038 } },
  { iata: "IAD", icao: "KIAD", name: "Washington Dulles Intl", city: "Dulles", state: "VA", location: { lat: 38.944, lng: -77.456 } },
  { iata: "BNA", icao: "KBNA", name: "Nashville Intl", city: "Nashville", state: "TN", location: { lat: 36.124, lng: -86.678 } },
  { iata: "MEM", icao: "KMEM", name: "Memphis Intl", city: "Memphis", state: "TN", location: { lat: 35.042, lng: -89.977 } },
  { iata: "TYS", icao: "KTYS", name: "McGhee Tyson", city: "Knoxville", state: "TN", location: { lat: 35.811, lng: -83.994 } },
  { iata: "CHA", icao: "KCHA", name: "Chattanooga Metropolitan", city: "Chattanooga", state: "TN", location: { lat: 35.035, lng: -85.204 } },
  { iata: "SDF", icao: "KSDF", name: "Louisville Muhammad Ali Intl", city: "Louisville", state: "KY", location: { lat: 38.174, lng: -85.736 } },
  { iata: "LEX", icao: "KLEX", name: "Blue Grass", city: "Lexington", state: "KY", location: { lat: 38.037, lng: -84.606 } },
  { iata: "PAH", icao: "KPAH", name: "Barkley Regional", city: "Paducah", state: "KY", location: { lat: 37.061, lng: -88.774 } },
  { iata: "CRW", icao: "KCRW", name: "Yeager", city: "Charleston", state: "WV", location: { lat: 38.373, lng: -81.593 } },
  { iata: "CKB", icao: "KCKB", name: "North Central West Virginia", city: "Clarksburg", state: "WV", location: { lat: 39.297, lng: -80.228 } },

  // Mid-Atlantic & Northeast
  { iata: "BWI", icao: "KBWI", name: "Baltimore/Washington Intl", city: "Baltimore", state: "MD", location: { lat: 39.175, lng: -76.668 } },
  { iata: "SBY", icao: "KSBY", name: "Salisbury-Ocean City Wicomico", city: "Salisbury", state: "MD", location: { lat: 38.340, lng: -75.510 } },
  { iata: "ILG", icao: "KILG", name: "Wilmington", city: "Wilmington", state: "DE", location: { lat: 39.679, lng: -75.607 } },
  { iata: "PHL", icao: "KPHL", name: "Philadelphia Intl", city: "Philadelphia", state: "PA", location: { lat: 39.872, lng: -75.241 } },
  { iata: "PIT", icao: "KPIT", name: "Pittsburgh Intl", city: "Pittsburgh", state: "PA", location: { lat: 40.491, lng: -80.233 } },
  { iata: "MDT", icao: "KMDT", name: "Harrisburg Intl", city: "Harrisburg", state: "PA", location: { lat: 40.194, lng: -76.763 } },
  { iata: "IPT", icao: "KIPT", name: "Williamsport Regional", city: "Williamsport", state: "PA", location: { lat: 41.242, lng: -76.921 } },
  { iata: "ERI", icao: "KERI", name: "Erie Intl", city: "Erie", state: "PA", location: { lat: 42.083, lng: -80.174 } },
  { iata: "ABE", icao: "KABE", name: "Lehigh Valley Intl", city: "Allentown", state: "PA", location: { lat: 40.652, lng: -75.441 } },
  { iata: "EWR", icao: "KEWR", name: "Newark Liberty Intl", city: "Newark", state: "NJ", location: { lat: 40.692, lng: -74.169 } },
  { iata: "ACY", icao: "KACY", name: "Atlantic City Intl", city: "Atlantic City", state: "NJ", location: { lat: 39.458, lng: -74.577 } },
  { iata: "LGA", icao: "KLGA", name: "LaGuardia", city: "New York", state: "NY", location: { lat: 40.777, lng: -73.873 } },
  { iata: "JFK", icao: "KJFK", name: "John F. Kennedy Intl", city: "New York", state: "NY", location: { lat: 40.640, lng: -73.779 } },
  { iata: "ALB", icao: "KALB", name: "Albany Intl", city: "Albany", state: "NY", location: { lat: 42.748, lng: -73.802 } },
  { iata: "SYR", icao: "KSYR", name: "Syracuse Hancock Intl", city: "Syracuse", state: "NY", location: { lat: 43.111, lng: -76.106 } },
  { iata: "ROC", icao: "KROC", name: "Greater Rochester Intl", city: "Rochester", state: "NY", location: { lat: 43.119, lng: -77.672 } },
  { iata: "BUF", icao: "KBUF", name: "Buffalo Niagara Intl", city: "Buffalo", state: "NY", location: { lat: 42.941, lng: -78.732 } },
  { iata: "PBG", icao: "KPBG", name: "Plattsburgh Intl", city: "Plattsburgh", state: "NY", location: { lat: 44.651, lng: -73.468 } },
  { iata: "BDL", icao: "KBDL", name: "Bradley Intl", city: "Hartford", state: "CT", location: { lat: 41.939, lng: -72.683 } },
  { iata: "PVD", icao: "KPVD", name: "Rhode Island T.F. Green Intl", city: "Providence", state: "RI", location: { lat: 41.724, lng: -71.428 } },
  { iata: "BOS", icao: "KBOS", name: "Boston Logan Intl", city: "Boston", state: "MA", location: { lat: 42.364, lng: -71.005 } },
  { iata: "ORH", icao: "KORH", name: "Worcester Regional", city: "Worcester", state: "MA", location: { lat: 42.267, lng: -71.876 } },
  { iata: "BTV", icao: "KBTV", name: "Patrick Leahy Burlington Intl", city: "Burlington", state: "VT", location: { lat: 44.472, lng: -73.153 } },
  { iata: "LEB", icao: "KLEB", name: "Lebanon Municipal", city: "Lebanon", state: "NH", location: { lat: 43.626, lng: -72.304 } },
  { iata: "MHT", icao: "KMHT", name: "Manchester-Boston Regional", city: "Manchester", state: "NH", location: { lat: 42.933, lng: -71.436 } },
  { iata: "PWM", icao: "KPWM", name: "Portland Intl Jetport", city: "Portland", state: "ME", location: { lat: 43.646, lng: -70.309 } },
  { iata: "BGR", icao: "KBGR", name: "Bangor Intl", city: "Bangor", state: "ME", location: { lat: 44.807, lng: -68.828 } },
  { iata: "PQI", icao: "KPQI", name: "Presque Isle Intl", city: "Presque Isle", state: "ME", location: { lat: 46.689, lng: -68.045 } },

  // Midwest & Plains
  { iata: "ORD", icao: "KORD", name: "Chicago O'Hare Intl", city: "Chicago", state: "IL", location: { lat: 41.979, lng: -87.904 } },
  { iata: "MDW", icao: "KMDW", name: "Chicago Midway Intl", city: "Chicago", state: "IL", location: { lat: 41.786, lng: -87.752 } },
  { iata: "SPI", icao: "KSPI", name: "Abraham Lincoln Capital", city: "Springfield", state: "IL", location: { lat: 39.844, lng: -89.678 } },
  { iata: "PIA", icao: "KPIA", name: "General Wayne A. Downing Peoria Intl", city: "Peoria", state: "IL", location: { lat: 40.664, lng: -89.693 } },
  { iata: "IND", icao: "KIND", name: "Indianapolis Intl", city: "Indianapolis", state: "IN", location: { lat: 39.717, lng: -86.294 } },
  { iata: "FWA", icao: "KFWA", name: "Fort Wayne Intl", city: "Fort Wayne", state: "IN", location: { lat: 40.978, lng: -85.195 } },
  { iata: "EVV", icao: "KEVV", name: "Evansville Regional", city: "Evansville", state: "IN", location: { lat: 38.037, lng: -87.532 } },
  { iata: "CLE", icao: "KCLE", name: "Cleveland Hopkins Intl", city: "Cleveland", state: "OH", location: { lat: 41.412, lng: -81.850 } },
  { iata: "CMH", icao: "KCMH", name: "John Glenn Columbus Intl", city: "Columbus", state: "OH", location: { lat: 39.998, lng: -82.892 } },
  { iata: "CVG", icao: "KCVG", name: "Cincinnati/Northern Kentucky Intl", city: "Hebron", state: "OH", location: { lat: 39.049, lng: -84.668 } },
  { iata: "DAY", icao: "KDAY", name: "James M. Cox Dayton Intl", city: "Dayton", state: "OH", location: { lat: 39.902, lng: -84.219 } },
  { iata: "TOL", icao: "KTOL", name: "Eugene F. Kranz Toledo Express", city: "Toledo", state: "OH", location: { lat: 41.587, lng: -83.808 } },
  { iata: "DTW", icao: "KDTW", name: "Detroit Metropolitan Wayne County", city: "Detroit", state: "MI", location: { lat: 42.212, lng: -83.353 } },
  { iata: "GRR", icao: "KGRR", name: "Gerald R. Ford Intl", city: "Grand Rapids", state: "MI", location: { lat: 42.881, lng: -85.523 } },
  { iata: "TVC", icao: "KTVC", name: "Cherry Capital", city: "Traverse City", state: "MI", location: { lat: 44.741, lng: -85.582 } },
  { iata: "MQT", icao: "KSAW", name: "Marquette Sawyer Regional", city: "Marquette", state: "MI", location: { lat: 46.354, lng: -87.395 } },
  { iata: "CMX", icao: "KCMX", name: "Houghton County Memorial", city: "Hancock", state: "MI", location: { lat: 47.168, lng: -88.489 } },
  { iata: "CIU", icao: "KCIU", name: "Chippewa County Intl", city: "Sault Ste. Marie", state: "MI", location: { lat: 46.251, lng: -84.472 } },
  { iata: "MKE", icao: "KMKE", name: "Milwaukee Mitchell Intl", city: "Milwaukee", state: "WI", location: { lat: 42.947, lng: -87.897 } },
  { iata: "MSN", icao: "KMSN", name: "Dane County Regional", city: "Madison", state: "WI", location: { lat: 43.140, lng: -89.338 } },
  { iata: "GRB", icao: "KGRB", name: "Green Bay Austin Straubel Intl", city: "Green Bay", state: "WI", location: { lat: 44.485, lng: -88.130 } },
  { iata: "CWA", icao: "KCWA", name: "Central Wisconsin", city: "Mosinee", state: "WI", location: { lat: 44.778, lng: -89.667 } },
  { iata: "LSE", icao: "KLSE", name: "La Crosse Regional", city: "La Crosse", state: "WI", location: { lat: 43.879, lng: -91.257 } },
  { iata: "MSP", icao: "KMSP", name: "Minneapolis-Saint Paul Intl", city: "Minneapolis", state: "MN", location: { lat: 44.882, lng: -93.222 } },
  { iata: "STP", icao: "KSTP", name: "St. Paul Downtown (Holman Field)", city: "St. Paul", state: "MN", location: { lat: 44.935, lng: -93.060 } },
  { iata: "RST", icao: "KRST", name: "Rochester Intl", city: "Rochester", state: "MN", location: { lat: 43.908, lng: -92.500 } },
  { iata: "DLH", icao: "KDLH", name: "Duluth Intl", city: "Duluth", state: "MN", location: { lat: 46.842, lng: -92.194 } },
  { iata: "BJI", icao: "KBJI", name: "Bemidji Regional", city: "Bemidji", state: "MN", location: { lat: 47.509, lng: -94.934 } },
  { iata: "INL", icao: "KINL", name: "Falls Intl", city: "International Falls", state: "MN", location: { lat: 48.566, lng: -93.403 } },
  { iata: "DSM", icao: "KDSM", name: "Des Moines Intl", city: "Des Moines", state: "IA", location: { lat: 41.534, lng: -93.663 } },
  { iata: "CID", icao: "KCID", name: "Eastern Iowa", city: "Cedar Rapids", state: "IA", location: { lat: 41.885, lng: -91.711 } },
  { iata: "SUX", icao: "KSUX", name: "Sioux Gateway", city: "Sioux City", state: "IA", location: { lat: 42.403, lng: -96.384 } },
  { iata: "STL", icao: "KSTL", name: "St. Louis Lambert Intl", city: "St. Louis", state: "MO", location: { lat: 38.749, lng: -90.370 } },
  { iata: "MCI", icao: "KMCI", name: "Kansas City Intl", city: "Kansas City", state: "MO", location: { lat: 39.298, lng: -94.714 } },
  { iata: "SGF", icao: "KSGF", name: "Springfield-Branson National", city: "Springfield", state: "MO", location: { lat: 37.246, lng: -93.389 } },
  { iata: "COU", icao: "KCOU", name: "Columbia Regional", city: "Columbia", state: "MO", location: { lat: 38.818, lng: -92.220 } },
  { iata: "FAR", icao: "KFAR", name: "Hector Intl", city: "Fargo", state: "ND", location: { lat: 46.921, lng: -96.816 } },
  { iata: "BIS", icao: "KBIS", name: "Bismarck Municipal", city: "Bismarck", state: "ND", location: { lat: 46.773, lng: -100.746 } },
  { iata: "MOT", icao: "KMOT", name: "Minot Intl", city: "Minot", state: "ND", location: { lat: 48.259, lng: -101.280 } },
  { iata: "XWA", icao: "KXWA", name: "Williston Basin Intl", city: "Williston", state: "ND", location: { lat: 48.261, lng: -103.751 } },
  { iata: "DIK", icao: "KDIK", name: "Dickinson Theodore Roosevelt Regional", city: "Dickinson", state: "ND", location: { lat: 46.797, lng: -102.802 } },
  { iata: "FSD", icao: "KFSD", name: "Sioux Falls Regional", city: "Sioux Falls", state: "SD", location: { lat: 43.582, lng: -96.742 } },
  { iata: "RAP", icao: "KRAP", name: "Rapid City Regional", city: "Rapid City", state: "SD", location: { lat: 44.045, lng: -103.057 } },
  { iata: "PIR", icao: "KPIR", name: "Pierre Regional", city: "Pierre", state: "SD", location: { lat: 44.383, lng: -100.286 } },
  { iata: "OMA", icao: "KOMA", name: "Eppley Airfield", city: "Omaha", state: "NE", location: { lat: 41.303, lng: -95.894 } },
  { iata: "LNK", icao: "KLNK", name: "Lincoln", city: "Lincoln", state: "NE", location: { lat: 40.851, lng: -96.759 } },
  { iata: "GRI", icao: "KGRI", name: "Central Nebraska Regional", city: "Grand Island", state: "NE", location: { lat: 40.967, lng: -98.309 } },
  { iata: "LBF", icao: "KLBF", name: "North Platte Regional", city: "North Platte", state: "NE", location: { lat: 41.126, lng: -100.684 } },
  { iata: "BFF", icao: "KBFF", name: "Western Nebraska Regional", city: "Scottsbluff", state: "NE", location: { lat: 41.874, lng: -103.596 } },
  { iata: "ICT", icao: "KICT", name: "Wichita Dwight D. Eisenhower National", city: "Wichita", state: "KS", location: { lat: 37.650, lng: -97.433 } },
  { iata: "DDC", icao: "KDDC", name: "Dodge City Regional", city: "Dodge City", state: "KS", location: { lat: 37.763, lng: -99.966 } },
  { iata: "HYS", icao: "KHYS", name: "Hays Regional", city: "Hays", state: "KS", location: { lat: 38.842, lng: -99.273 } },
  { iata: "OKC", icao: "KOKC", name: "Will Rogers World", city: "Oklahoma City", state: "OK", location: { lat: 35.393, lng: -97.601 } },
  { iata: "TUL", icao: "KTUL", name: "Tulsa Intl", city: "Tulsa", state: "OK", location: { lat: 36.198, lng: -95.888 } },
  { iata: "LAW", icao: "KLAW", name: "Lawton-Fort Sill Regional", city: "Lawton", state: "OK", location: { lat: 34.568, lng: -98.417 } },

  // Mountain West & Southwest
  { iata: "DEN", icao: "KDEN", name: "Denver Intl", city: "Denver", state: "CO", location: { lat: 39.862, lng: -104.673 } },
  { iata: "COS", icao: "KCOS", name: "Colorado Springs", city: "Colorado Springs", state: "CO", location: { lat: 38.806, lng: -104.700 } },
  { iata: "GJT", icao: "KGJT", name: "Grand Junction Regional", city: "Grand Junction", state: "CO", location: { lat: 39.122, lng: -108.527 } },
  { iata: "DRO", icao: "KDRO", name: "Durango-La Plata County", city: "Durango", state: "CO", location: { lat: 37.152, lng: -107.754 } },
  { iata: "ALS", icao: "KALS", name: "San Luis Valley Regional", city: "Alamosa", state: "CO", location: { lat: 37.435, lng: -105.867 } },
  { iata: "ABQ", icao: "KABQ", name: "Albuquerque International Sunport", city: "Albuquerque", state: "NM", location: { lat: 35.040, lng: -106.609 } },
  { iata: "ROW", icao: "KROW", name: "Roswell Air Center", city: "Roswell", state: "NM", location: { lat: 33.302, lng: -104.531 } },
  { iata: "FMN", icao: "KFMN", name: "Four Corners Regional", city: "Farmington", state: "NM", location: { lat: 36.741, lng: -108.230 } },
  { iata: "PHX", icao: "KPHX", name: "Phoenix Sky Harbor Intl", city: "Phoenix", state: "AZ", location: { lat: 33.434, lng: -112.012 } },
  { iata: "TUS", icao: "KTUS", name: "Tucson Intl", city: "Tucson", state: "AZ", location: { lat: 32.116, lng: -110.941 } },
  { iata: "FLG", icao: "KFLG", name: "Flagstaff Pulliam", city: "Flagstaff", state: "AZ", location: { lat: 35.140, lng: -111.671 } },
  { iata: "YUM", icao: "KYUM", name: "Yuma Intl", city: "Yuma", state: "AZ", location: { lat: 32.657, lng: -114.606 } },
  { iata: "SLC", icao: "KSLC", name: "Salt Lake City Intl", city: "Salt Lake City", state: "UT", location: { lat: 40.788, lng: -111.978 } },
  { iata: "SGU", icao: "KSGU", name: "St. George Regional", city: "St. George", state: "UT", location: { lat: 37.036, lng: -113.510 } },
  { iata: "CNY", icao: "KCNY", name: "Canyonlands Regional", city: "Moab", state: "UT", location: { lat: 38.755, lng: -109.755 } },
  { iata: "LAS", icao: "KLAS", name: "Harry Reid Intl", city: "Las Vegas", state: "NV", location: { lat: 36.080, lng: -115.152 } },
  { iata: "RNO", icao: "KRNO", name: "Reno-Tahoe Intl", city: "Reno", state: "NV", location: { lat: 39.499, lng: -119.768 } },
  { iata: "EKO", icao: "KEKO", name: "Elko Regional", city: "Elko", state: "NV", location: { lat: 40.825, lng: -115.792 } },
  { iata: "TPH", icao: "KTPH", name: "Tonopah", city: "Tonopah", state: "NV", location: { lat: 38.060, lng: -117.087 } },
  { iata: "BOI", icao: "KBOI", name: "Boise", city: "Boise", state: "ID", location: { lat: 43.564, lng: -116.223 } },
  { iata: "IDA", icao: "KIDA", name: "Idaho Falls Regional", city: "Idaho Falls", state: "ID", location: { lat: 43.515, lng: -112.071 } },
  { iata: "LWS", icao: "KLWS", name: "Lewiston-Nez Perce County", city: "Lewiston", state: "ID", location: { lat: 46.375, lng: -117.015 } },
  { iata: "TWF", icao: "KTWF", name: "Magic Valley Regional", city: "Twin Falls", state: "ID", location: { lat: 42.482, lng: -114.488 } },
  { iata: "BIL", icao: "KBIL", name: "Billings Logan Intl", city: "Billings", state: "MT", location: { lat: 45.808, lng: -108.543 } },
  { iata: "MSO", icao: "KMSO", name: "Missoula Montana", city: "Missoula", state: "MT", location: { lat: 46.916, lng: -114.091 } },
  { iata: "BZN", icao: "KBZN", name: "Bozeman Yellowstone Intl", city: "Bozeman", state: "MT", location: { lat: 45.777, lng: -111.153 } },
  { iata: "GTF", icao: "KGTF", name: "Great Falls Intl", city: "Great Falls", state: "MT", location: { lat: 47.482, lng: -111.371 } },
  { iata: "GGW", icao: "KGGW", name: "Wokal Field / Glasgow Intl", city: "Glasgow", state: "MT", location: { lat: 48.213, lng: -106.615 } },
  { iata: "MLS", icao: "KMLS", name: "Frank Wiley Field", city: "Miles City", state: "MT", location: { lat: 46.428, lng: -105.886 } },
  { iata: "FCA", icao: "KGPI", name: "Glacier Park Intl", city: "Kalispell", state: "MT", location: { lat: 48.311, lng: -114.256 } },
  { iata: "CPR", icao: "KCPR", name: "Casper/Natrona County Intl", city: "Casper", state: "WY", location: { lat: 42.908, lng: -106.464 } },
  { iata: "CYS", icao: "KCYS", name: "Cheyenne Regional", city: "Cheyenne", state: "WY", location: { lat: 41.156, lng: -104.812 } },
  { iata: "JAC", icao: "KJAC", name: "Jackson Hole", city: "Jackson", state: "WY", location: { lat: 43.607, lng: -110.738 } },
  { iata: "GCC", icao: "KGCC", name: "Northeast Wyoming Regional", city: "Gillette", state: "WY", location: { lat: 44.349, lng: -105.539 } },
  { iata: "RKS", icao: "KRKS", name: "Southwest Wyoming Regional", city: "Rock Springs", state: "WY", location: { lat: 41.594, lng: -109.065 } },

  // West Coast, Alaska & Hawaii
  { iata: "LAX", icao: "KLAX", name: "Los Angeles Intl", city: "Los Angeles", state: "CA", location: { lat: 33.943, lng: -118.408 } },
  { iata: "SAN", icao: "KSAN", name: "San Diego Intl", city: "San Diego", state: "CA", location: { lat: 32.734, lng: -117.190 } },
  { iata: "SFO", icao: "KSFO", name: "San Francisco Intl", city: "San Francisco", state: "CA", location: { lat: 37.619, lng: -122.375 } },
  { iata: "OAK", icao: "KOAK", name: "Oakland Intl", city: "Oakland", state: "CA", location: { lat: 37.721, lng: -122.221 } },
  { iata: "SJC", icao: "KSJC", name: "San Jose Mineta Intl", city: "San Jose", state: "CA", location: { lat: 37.363, lng: -121.929 } },
  { iata: "SMF", icao: "KSMF", name: "Sacramento Intl", city: "Sacramento", state: "CA", location: { lat: 38.695, lng: -121.591 } },
  { iata: "FAT", icao: "KFAT", name: "Fresno Yosemite Intl", city: "Fresno", state: "CA", location: { lat: 36.776, lng: -119.718 } },
  { iata: "BFL", icao: "KBFL", name: "Meadows Field", city: "Bakersfield", state: "CA", location: { lat: 35.434, lng: -119.057 } },
  { iata: "RDD", icao: "KRDD", name: "Redding Regional", city: "Redding", state: "CA", location: { lat: 40.509, lng: -122.293 } },
  { iata: "ACV", icao: "KACV", name: "California Redwood Coast-Humboldt", city: "Arcata", state: "CA", location: { lat: 40.978, lng: -124.109 } },
  { iata: "SBA", icao: "KSBA", name: "Santa Barbara Municipal", city: "Santa Barbara", state: "CA", location: { lat: 34.426, lng: -119.840 } },
  { iata: "PSP", icao: "KPSP", name: "Palm Springs Intl", city: "Palm Springs", state: "CA", location: { lat: 33.830, lng: -116.507 } },
  { iata: "PDX", icao: "KPDX", name: "Portland Intl", city: "Portland", state: "OR", location: { lat: 45.589, lng: -122.598 } },
  { iata: "EUG", icao: "KEUG", name: "Eugene", city: "Eugene", state: "OR", location: { lat: 44.125, lng: -123.212 } },
  { iata: "MFR", icao: "KMFR", name: "Rogue Valley Intl-Medford", city: "Medford", state: "OR", location: { lat: 42.374, lng: -122.873 } },
  { iata: "RDM", icao: "KRDM", name: "Roberts Field", city: "Redmond", state: "OR", location: { lat: 44.254, lng: -121.150 } },
  { iata: "LMT", icao: "KLMT", name: "Crater Lake-Klamath Regional", city: "Klamath Falls", state: "OR", location: { lat: 42.156, lng: -121.733 } },
  { iata: "BNO", icao: "KBNO", name: "Burns Municipal", city: "Burns", state: "OR", location: { lat: 43.592, lng: -118.954 } },
  { iata: "SEA", icao: "KSEA", name: "Seattle-Tacoma Intl", city: "Seattle", state: "WA", location: { lat: 47.450, lng: -122.309 } },
  { iata: "BFI", icao: "KBFI", name: "Boeing Field / King County Intl", city: "Seattle", state: "WA", location: { lat: 47.530, lng: -122.302 } },
  { iata: "GEG", icao: "KGEG", name: "Spokane Intl", city: "Spokane", state: "WA", location: { lat: 47.620, lng: -117.534 } },
  { iata: "PSC", icao: "KPSC", name: "Tri-Cities", city: "Pasco", state: "WA", location: { lat: 46.265, lng: -119.119 } },
  { iata: "BLI", icao: "KBLI", name: "Bellingham Intl", city: "Bellingham", state: "WA", location: { lat: 48.793, lng: -122.538 } },

  // Alaska
  { iata: "ANC", icao: "PANC", name: "Ted Stevens Anchorage Intl", city: "Anchorage", state: "AK", location: { lat: 61.174, lng: -149.996 } },
  { iata: "FAI", icao: "PAFA", name: "Fairbanks Intl", city: "Fairbanks", state: "AK", location: { lat: 64.815, lng: -147.856 } },
  { iata: "JNU", icao: "PAJN", name: "Juneau Intl", city: "Juneau", state: "AK", location: { lat: 58.355, lng: -134.576 } },
  { iata: "KTN", icao: "PAKT", name: "Ketchikan Intl", city: "Ketchikan", state: "AK", location: { lat: 55.356, lng: -131.714 } },
  { iata: "SIT", icao: "PASI", name: "Sitka Rocky Gutierrez", city: "Sitka", state: "AK", location: { lat: 57.047, lng: -135.362 } },
  { iata: "BET", icao: "PABE", name: "Bethel", city: "Bethel", state: "AK", location: { lat: 60.779, lng: -161.838 } },
  { iata: "OME", icao: "PAOM", name: "Nome", city: "Nome", state: "AK", location: { lat: 64.512, lng: -165.445 } },
  { iata: "OTZ", icao: "PAOT", name: "Ralph Wien Memorial", city: "Kotzebue", state: "AK", location: { lat: 66.885, lng: -162.599 } },
  { iata: "ADQ", icao: "PADQ", name: "Kodiak Benny Benson State", city: "Kodiak", state: "AK", location: { lat: 57.750, lng: -152.494 } },
  { iata: "BRW", icao: "PABR", name: "Wiley Post-Will Rogers Memorial", city: "Utqiagvik", state: "AK", location: { lat: 71.285, lng: -156.766 } },
  { iata: "DUT", icao: "PADU", name: "Unalaska", city: "Unalaska", state: "AK", location: { lat: 53.900, lng: -166.544 } },
  { iata: "CDV", icao: "PACV", name: "Merle K. (Mudhole) Smith", city: "Cordova", state: "AK", location: { lat: 60.492, lng: -145.478 } },
  { iata: "AKN", icao: "PAKN", name: "King Salmon", city: "King Salmon", state: "AK", location: { lat: 58.677, lng: -156.649 } },

  // Hawaii
  { iata: "HNL", icao: "PHNL", name: "Daniel K. Inouye Intl", city: "Honolulu", state: "HI", location: { lat: 21.319, lng: -157.922 } },
  { iata: "OGG", icao: "PHOG", name: "Kahului", city: "Kahului", state: "HI", location: { lat: 20.899, lng: -156.430 } },
  { iata: "KOA", icao: "PHKO", name: "Ellison Onizuka Kona Intl", city: "Kailua-Kona", state: "HI", location: { lat: 19.739, lng: -156.046 } },
  { iata: "ITO", icao: "PHTO", name: "Hilo Intl", city: "Hilo", state: "HI", location: { lat: 19.720, lng: -155.048 } },
  { iata: "LIH", icao: "PHLI", name: "Lihue", city: "Lihue", state: "HI", location: { lat: 21.976, lng: -159.339 } },
  { iata: "MKK", icao: "PHMK", name: "Molokai", city: "Kaunakakai", state: "HI", location: { lat: 21.153, lng: -157.096 } },
  { iata: "LNY", icao: "PHNY", name: "Lanai", city: "Lanai City", state: "HI", location: { lat: 20.786, lng: -156.951 } },
];

export function formatAirportLabel(airport: MedicalAirport): string {
  return `${airport.iata} · ${airport.name}`;
}

/**
 * Returns the nearest fixed-wing-capable medical airport within `maxRadiusNm`
 * (default 75 nm) of `point`, or null if none is within range.
 */
export function nearestAirport(
  point: LatLng,
  maxRadiusNm = FIXED_WING_MAX_AIRPORT_NM,
): { airport: MedicalAirport; distanceNm: number } | null {
  let best: { airport: MedicalAirport; distanceNm: number } | null = null;
  for (const airport of MEDICAL_AIRPORTS) {
    const d = haversineNm(point, airport.location);
    if (d <= maxRadiusNm && (!best || d < best.distanceNm)) {
      best = { airport, distanceNm: d };
    }
  }
  return best;
}
