/**
 * Launch geography (decision 8.4: India only, curated list, no maps API).
 *
 * Coordinates are APPROXIMATE public neighbourhood centroids, used only to show
 * rounded distances ("~4 km"). They are not addresses. Verify/extend before launch;
 * admins can edit areas after seeding.
 */
type AreaSeed = [name: string, lat: number, lng: number];
type CitySeed = { name: string; state: string; lat: number; lng: number; areas: AreaSeed[] };

export const CITIES: CitySeed[] = [
  {
    name: "Bengaluru",
    state: "Karnataka",
    lat: 12.9716,
    lng: 77.5946,
    areas: [
      ["Koramangala", 12.9352, 77.6245],
      ["Indiranagar", 12.9784, 77.6408],
      ["HSR Layout", 12.9116, 77.6474],
      ["Jayanagar", 12.925, 77.5938],
      ["Whitefield", 12.9698, 77.75],
      ["Malleshwaram", 13.0035, 77.571],
      ["BTM Layout", 12.9166, 77.6101],
      ["Electronic City", 12.8452, 77.6602],
    ],
  },
  {
    name: "Mumbai",
    state: "Maharashtra",
    lat: 19.076,
    lng: 72.8777,
    areas: [
      ["Bandra West", 19.0596, 72.8295],
      ["Andheri West", 19.1364, 72.8296],
      ["Powai", 19.1176, 72.906],
      ["Colaba", 18.9067, 72.8147],
      ["Dadar", 19.0178, 72.8478],
      ["Lower Parel", 18.998, 72.8302],
      ["Goregaon", 19.1663, 72.8526],
    ],
  },
  {
    name: "Delhi",
    state: "Delhi",
    lat: 28.6139,
    lng: 77.209,
    areas: [
      ["Hauz Khas", 28.5494, 77.2001],
      ["Connaught Place", 28.6315, 77.2167],
      ["Lajpat Nagar", 28.5677, 77.2433],
      ["Dwarka", 28.5921, 77.046],
      ["Rohini", 28.7495, 77.0565],
      ["North Campus", 28.688, 77.21],
      ["Saket", 28.5245, 77.2066],
    ],
  },
  {
    name: "Gurugram",
    state: "Haryana",
    lat: 28.4595,
    lng: 77.0266,
    areas: [
      ["DLF Phase 1", 28.472, 77.093],
      ["Golf Course Road", 28.453, 77.1],
      ["Sohna Road", 28.41, 77.042],
      ["Sector 56", 28.4211, 77.1006],
    ],
  },
  {
    name: "Noida",
    state: "Uttar Pradesh",
    lat: 28.5355,
    lng: 77.391,
    areas: [
      ["Sector 18", 28.57, 77.326],
      ["Sector 62", 28.627, 77.365],
      ["Greater Noida", 28.4744, 77.504],
    ],
  },
  {
    name: "Hyderabad",
    state: "Telangana",
    lat: 17.385,
    lng: 78.4867,
    areas: [
      ["Banjara Hills", 17.4156, 78.4347],
      ["Gachibowli", 17.4401, 78.3489],
      ["Madhapur", 17.4483, 78.3915],
      ["Kukatpally", 17.4948, 78.3996],
      ["Secunderabad", 17.4399, 78.4983],
    ],
  },
  {
    name: "Pune",
    state: "Maharashtra",
    lat: 18.5204,
    lng: 73.8567,
    areas: [
      ["Koregaon Park", 18.5362, 73.893],
      ["Kothrud", 18.5074, 73.8077],
      ["Viman Nagar", 18.5679, 73.9143],
      ["Hinjewadi", 18.5913, 73.7389],
      ["Shivajinagar", 18.5308, 73.8475],
      ["Baner", 18.559, 73.7868],
    ],
  },
  {
    name: "Chennai",
    state: "Tamil Nadu",
    lat: 13.0827,
    lng: 80.2707,
    areas: [
      ["T. Nagar", 13.0418, 80.2341],
      ["Adyar", 13.0012, 80.2565],
      ["Anna Nagar", 13.085, 80.2101],
      ["Velachery", 12.9815, 80.218],
      ["Sholinganallur", 12.901, 80.2279],
    ],
  },
  {
    name: "Kolkata",
    state: "West Bengal",
    lat: 22.5726,
    lng: 88.3639,
    areas: [
      ["Park Street", 22.5525, 88.352],
      ["Salt Lake", 22.58, 88.42],
      ["College Street", 22.576, 88.363],
      ["Ballygunge", 22.527, 88.365],
      ["New Town", 22.59, 88.48],
    ],
  },
  {
    name: "Ahmedabad",
    state: "Gujarat",
    lat: 23.0225,
    lng: 72.5714,
    areas: [
      ["Navrangpura", 23.0365, 72.5611],
      ["Satellite", 23.03, 72.517],
      ["Bodakdev", 23.04, 72.507],
      ["Maninagar", 22.996, 72.603],
    ],
  },
  {
    name: "Jaipur",
    state: "Rajasthan",
    lat: 26.9124,
    lng: 75.7873,
    areas: [
      ["C-Scheme", 26.905, 75.8],
      ["Malviya Nagar", 26.855, 75.815],
      ["Vaishali Nagar", 26.912, 75.743],
      ["Mansarovar", 26.87, 75.76],
    ],
  },
  {
    name: "Chandigarh",
    state: "Chandigarh",
    lat: 30.7333,
    lng: 76.7794,
    areas: [
      ["Sector 17", 30.741, 76.782],
      ["Sector 35", 30.722, 76.76],
      ["Sector 14", 30.76, 76.768],
    ],
  },
  {
    name: "Indore",
    state: "Madhya Pradesh",
    lat: 22.7196,
    lng: 75.8577,
    areas: [
      ["Vijay Nagar", 22.753, 75.893],
      ["Palasia", 22.724, 75.884],
      ["Rajwada", 22.718, 75.855],
    ],
  },
  {
    name: "Kochi",
    state: "Kerala",
    lat: 9.9312,
    lng: 76.2673,
    areas: [
      ["Edappally", 10.0261, 76.3083],
      ["Kakkanad", 10.0159, 76.3419],
      ["Fort Kochi", 9.9658, 76.2421],
      ["MG Road", 9.971, 76.285],
    ],
  },
  {
    name: "Lucknow",
    state: "Uttar Pradesh",
    lat: 26.8467,
    lng: 80.9462,
    areas: [
      ["Hazratganj", 26.85, 80.945],
      ["Gomti Nagar", 26.85, 81.0],
      ["Aliganj", 26.89, 80.94],
      ["Indira Nagar", 26.88, 80.995],
    ],
  },
];
