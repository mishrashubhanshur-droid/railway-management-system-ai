// Real geographic coordinates [latitude, longitude] for Indian Railways stations.
export const STATION_COORDS = {
  HWH: [22.5839, 88.3426],   // Howrah
  SDAH: [22.5675, 88.3709],  // Sealdah
  BWN: [23.2504, 87.8705],   // Barddhaman Jn
  DGR: [23.4939, 87.3198],   // Durgapur
  ASN: [23.6913, 86.9747],   // Asansol Jn
  DHN: [23.7957, 86.4280],   // Dhanbad Jn
  GAYA: [24.8058, 84.9994],  // Gaya Jn
  JSME: [24.5136, 86.6476],  // Jasidih Jn
  KIUL: [25.1714, 86.1052],  // Kiul Jn
  PNBE: [25.6030, 85.1376],  // Patna Jn
  BXR: [25.5647, 83.9777],   // Buxar
  DDU: [25.2804, 83.1190],   // Pt DD Upadhyaya
  BSB: [25.3266, 82.9869],   // Varanasi Jn
  PRYJ: [25.4448, 81.8256],  // Prayagraj Jn
  PCOI: [25.3886, 81.8548],  // Prayagraj Chheoki
  CNB: [26.4539, 80.3510],   // Kanpur Central
  ALJN: [27.8906, 78.0754],  // Aligarh Jn
  GZB: [28.6502, 77.4292],   // Ghaziabad
  NDLS: [28.6429, 77.2191],  // New Delhi
  ANVT: [28.6477, 77.3156],  // Anand Vihar
  LKO: [26.8318, 80.9191],   // Lucknow NR
  GKP: [26.7483, 83.3818],   // Gorakhpur Jn
  BJU: [25.4754, 85.9746],   // Barauni Jn
  KIR: [25.5401, 87.5718],   // Katihar Jn
  NJP: [26.6836, 88.4426],   // New Jalpaiguri
  NBQ: [26.4694, 90.5620],   // New Bongaigaon
  GHY: [26.1818, 91.7510],   // Guwahati
  DBRG: [27.4728, 94.9120],  // Dibrugarh
  KOTA: [25.2248, 75.8810],  // Kota Jn
  BRC: [22.3106, 73.1806],   // Vadodara Jn
  ST: [21.2049, 72.8407],    // Surat
  MMCT: [18.9696, 72.8193],  // Mumbai Central
  LTT: [19.0688, 72.8902],   // Mumbai LTT
  CSMT: [18.9398, 72.8355],  // Mumbai CSMT
  NK: [19.9469, 73.8414],    // Nashik Road
  BSL: [21.0455, 75.7885],   // Bhusaval Jn
  ET: [22.6085, 77.7670],    // Itarsi Jn
  JBP: [23.1656, 79.9502],   // Jabalpur
  BPL: [23.2676, 77.4126],   // Bhopal Jn
  GWL: [26.2156, 78.1828],   // Gwalior Jn
  VGLJ: [25.4484, 78.5685],  // Virangana Lakshmibai Jhansi
  AGC: [27.1589, 77.9906],   // Agra Cantt
  MTJ: [27.4774, 77.6749],   // Mathura Jn
  NGP: [21.1520, 79.0888],   // Nagpur
  SC: [17.4344, 78.5016],    // Secunderabad
  HYB: [17.3924, 78.4682],   // Hyderabad Decan
  BPQ: [19.8454, 79.3547],   // Balharshah
  BZA: [16.5186, 80.6199],   // Vijayawada Jn
  VSKP: [17.7219, 83.2896],  // Visakhapatnam
  BBS: [20.2666, 85.8436],   // Bhubaneswar
  PURI: [19.8065, 85.8434],  // Puri
  KGP: [22.3396, 87.3250],   // Kharagpur Jn
  MAS: [13.0827, 80.2757],   // MGR Chennai Central
  SBC: [12.9781, 77.5696],   // KSR Bengaluru
  MYS: [12.3166, 76.6458],   // Mysuru Jn
  KPD: [12.9721, 79.1381],   // Katpadi Jn
  DMM: [14.4150, 77.7215],   // Dharmavaram
  ASR: [31.6331, 74.8672],   // Amritsar Jn
  LDH: [30.9120, 75.8475],   // Ludhiana Jn
  UMB: [30.3378, 76.8278],   // Ambala Cantt
  FZR: [30.9255, 74.6131],   // Firozpur Cantt
  RKMP: [23.2211, 77.4393],  // Rani Kamalapati
  WL: [17.9689, 79.6122],    // Warangal
  KCG: [17.3910, 78.4998],   // Kacheguda
};

export function getStationCoords(code) {
  return STATION_COORDS[String(code || "").toUpperCase()] || null;
}
