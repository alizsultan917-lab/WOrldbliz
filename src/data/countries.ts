import type { CountryMetadata } from '../types/game';

/**
 * Curated real-world country metadata keyed by ISO-3166-1 numeric code (Natural Earth countries-50m).
 * Countries not explicitly listed are generated automatically using Natural Earth's real country name.
 */

export const COUNTRIES: Record<string, CountryMetadata> = {
  // === NORTH AMERICA ===
  '840': {
    iso: '840', name: 'United States', shortName: 'USA', continent: 'North America', capital: 'Washington, D.C.',
    color: '#3B6FB6', popMillions: 335, gdpWeight: 1.0, isMajor: true,
    subregions: ['New York', 'Virginia', 'Texas', 'California', 'Illinois', 'Florida', 'Georgia', 'Pennsylvania', 'Ohio', 'Michigan', 'Washington', 'Colorado', 'Arizona', 'Missouri', 'Minnesota', 'Louisiana', 'Nevada', 'Oregon', 'Alaska', 'Carolina', 'Montana', 'Kansas', 'Tennessee', 'Indiana', 'New England', 'Idaho', 'Dakota', 'New Mexico'],
  },
  '124': {
    iso: '124', name: 'Canada', shortName: 'Canada', continent: 'North America', capital: 'Ottawa',
    color: '#C75050', popMillions: 40, gdpWeight: 0.78, isMajor: true,
    subregions: ['Ontario', 'Quebec', 'British Columbia', 'Alberta', 'Manitoba', 'Saskatchewan', 'Nova Scotia', 'Yukon', 'Nunavut', 'Labrador', 'Newfoundland', 'Northwest Territories', 'Hudson Bay', 'Keewatin', 'Mackenzie'],
  },
  '484': {
    iso: '484', name: 'Mexico', shortName: 'Mexico', continent: 'North America', capital: 'Mexico City',
    color: '#3F8E5B', popMillions: 129, gdpWeight: 0.56, isMajor: true,
    subregions: ['Mexico Valley', 'Jalisco', 'Nuevo León', 'Veracruz', 'Yucatán', 'Sonora', 'Chihuahua', 'Oaxaca', 'Baja California', 'Sinaloa', 'Durango', 'Chiapas'],
  },
  '192': {
    iso: '192', name: 'Cuba', shortName: 'Cuba', continent: 'North America', capital: 'Havana',
    color: '#2F8A8A', popMillions: 11, gdpWeight: 0.3, subregions: ['Havana', 'Santiago', 'Camagüey'],
  },
  '320': { iso: '320', name: 'Guatemala', shortName: 'Guatemala', continent: 'North America', capital: 'Guatemala City', color: '#589AC4', popMillions: 18, gdpWeight: 0.28, subregions: ['Guatemala', 'Petén'] },
  '591': { iso: '591', name: 'Panama', shortName: 'Panama', continent: 'North America', capital: 'Panama City', color: '#A36B9E', popMillions: 4.4, gdpWeight: 0.36, subregions: ['Panama Canal', 'Chiriquí'] },
  '170': {
    iso: '170', name: 'Colombia', shortName: 'Colombia', continent: 'South America', capital: 'Bogotá',
    color: '#D4A83C', popMillions: 52, gdpWeight: 0.44,
    subregions: ['Bogotá', 'Antioquia', 'Valle del Cauca', 'Cartagena', 'Orinoquía', 'Amazonas'],
  },
  '862': {
    iso: '862', name: 'Venezuela', shortName: 'Venezuela', continent: 'South America', capital: 'Caracas',
    color: '#B55B4A', popMillions: 29, gdpWeight: 0.35,
    subregions: ['Caracas', 'Maracaibo', 'Orinoco', 'Guayana', 'Llanos'],
  },
  '076': {
    iso: '076', name: 'Brazil', shortName: 'Brazil', continent: 'South America', capital: 'Brasília',
    color: '#2E9958', popMillions: 215, gdpWeight: 0.72, isMajor: true,
    subregions: ['São Paulo', 'Rio de Janeiro', 'Brasília', 'Bahia', 'Minas Gerais', 'Paraná', 'Rio Grande', 'Amazonas', 'Pará', 'Mato Grosso', 'Ceará', 'Pernambuco', 'Goiás', 'Maranhão', 'Rondônia', 'Acre', 'Amapá', 'Tocantins', 'Roraima'],
  },
  '604': {
    iso: '604', name: 'Peru', shortName: 'Peru', continent: 'South America', capital: 'Lima',
    color: '#C76565', popMillions: 34, gdpWeight: 0.4,
    subregions: ['Lima', 'Cusco', 'Arequipa', 'Loreto', 'Piura', 'Ucayali'],
  },
  '068': {
    iso: '068', name: 'Bolivia', shortName: 'Bolivia', continent: 'South America', capital: 'La Paz',
    color: '#B08F3F', popMillions: 12, gdpWeight: 0.3,
    subregions: ['La Paz', 'Santa Cruz', 'Cochabamba', 'Potosí', 'Beni'],
  },
  '152': {
    iso: '152', name: 'Chile', shortName: 'Chile', continent: 'South America', capital: 'Santiago',
    color: '#466EB5', popMillions: 19.6, gdpWeight: 0.45,
    subregions: ['Santiago', 'Atacama', 'Valparaíso', 'Biobío', 'Patagonia'],
  },
  '032': {
    iso: '032', name: 'Argentina', shortName: 'Argentina', continent: 'South America', capital: 'Buenos Aires',
    color: '#5EA6D6', popMillions: 46, gdpWeight: 0.52, isMajor: true,
    subregions: ['Buenos Aires', 'Córdoba', 'Santa Fe', 'Mendoza', 'Salta', 'Patagonia', 'Tierra del Fuego', 'Chaco', 'Tucumán', 'Neuquén', 'Chubut'],
  },
  '858': { iso: '858', name: 'Uruguay', shortName: 'Uruguay', continent: 'South America', capital: 'Montevideo', color: '#4B8FB8', popMillions: 3.5, gdpWeight: 0.36, subregions: ['Montevideo', 'Salto'] },
  '600': { iso: '600', name: 'Paraguay', shortName: 'Paraguay', continent: 'South America', capital: 'Asunción', color: '#9E545F', popMillions: 7.4, gdpWeight: 0.28, subregions: ['Asunción', 'Chaco Boreal'] },
  '218': { iso: '218', name: 'Ecuador', shortName: 'Ecuador', continent: 'South America', capital: 'Quito', color: '#C29A3A', popMillions: 18, gdpWeight: 0.32, subregions: ['Quito', 'Guayaquil'] },

  // === EUROPE ===
  '826': {
    iso: '826', name: 'United Kingdom', shortName: 'UK', continent: 'Europe', capital: 'London',
    color: '#B5454E', popMillions: 68, gdpWeight: 0.88, isMajor: true, inEurope: true,
    subregions: ['London', 'Yorkshire', 'Scotland', 'Wales', 'Midlands', 'Lancashire', 'Ulster', 'Cornwall', 'Highlands', 'East Anglia'],
  },
  '372': {
    iso: '372', name: 'Ireland', shortName: 'Ireland', continent: 'Europe', capital: 'Dublin',
    color: '#46A06B', popMillions: 5.2, gdpWeight: 0.6, inEurope: true,
    subregions: ['Dublin', 'Munster', 'Connacht', 'Leinster'],
  },
  '250': {
    iso: '250', name: 'France', shortName: 'France', continent: 'Europe', capital: 'Paris',
    color: '#3B64AE', popMillions: 68, gdpWeight: 0.86, isMajor: true, inEurope: true,
    subregions: ['Île-de-France', 'Normandy', 'Brittany', 'Aquitaine', 'Provence', 'Burgundy', 'Lorraine', 'Occitanie', 'Rhône-Alpes', 'Picardy', 'Gascony', 'Loire', 'Alsace', 'Corsica'],
  },
  '724': {
    iso: '724', name: 'Spain', shortName: 'Spain', continent: 'Europe', capital: 'Madrid',
    color: '#D49A34', popMillions: 48, gdpWeight: 0.72, isMajor: true, inEurope: true,
    subregions: ['Castile', 'Catalonia', 'Andalusia', 'Aragon', 'Galicia', 'Valencia', 'Basque Country', 'Extremadura', 'León', 'Murcia'],
  },
  '620': {
    iso: '620', name: 'Portugal', shortName: 'Portugal', continent: 'Europe', capital: 'Lisbon',
    color: '#3A8254', popMillions: 10.4, gdpWeight: 0.54, inEurope: true,
    subregions: ['Lisbon', 'Porto', 'Alentejo', 'Algarve'],
  },
  '276': {
    iso: '276', name: 'Germany', shortName: 'Germany', continent: 'Europe', capital: 'Berlin',
    color: '#6A7582', popMillions: 84, gdpWeight: 0.94, isMajor: true, inEurope: true,
    subregions: ['Brandenburg', 'Bavaria', 'Rhineland', 'Saxony', 'Westphalia', 'Hanover', 'Baden', 'Swabia', 'Thuringia', 'Holstein', 'Pomerania', 'Hesse', 'Ruhr'],
  },
  '380': {
    iso: '380', name: 'Italy', shortName: 'Italy', continent: 'Europe', capital: 'Rome',
    color: '#4B9B6D', popMillions: 59, gdpWeight: 0.78, isMajor: true, inEurope: true,
    subregions: ['Latium', 'Lombardy', 'Tuscany', 'Veneto', 'Piedmont', 'Campania', 'Sicily', 'Sardinia', 'Apulia', 'Emilia', 'Calabria'],
  },
  '616': {
    iso: '616', name: 'Poland', shortName: 'Poland', continent: 'Europe', capital: 'Warsaw',
    color: '#C75866', popMillions: 38, gdpWeight: 0.64, isMajor: true, inEurope: true,
    subregions: ['Masovia', 'Silesia', 'Lesser Poland', 'Greater Poland', 'Pomerania', 'Galicia', 'Podlachia', 'Mazuria'],
  },
  '804': {
    iso: '804', name: 'Ukraine', shortName: 'Ukraine', continent: 'Europe', capital: 'Kyiv',
    color: '#4A89C7', popMillions: 38, gdpWeight: 0.5, isMajor: true, inEurope: true,
    subregions: ['Kyiv', 'Kharkiv', 'Odesa', 'Lviv', 'Dnipro', 'Donbas', 'Crimea', 'Volyn', 'Podolia', 'Zaporizhzhia', 'Poltava'],
  },
  '528': { iso: '528', name: 'Netherlands', shortName: 'Netherlands', continent: 'Europe', capital: 'Amsterdam', color: '#D97B30', popMillions: 18, gdpWeight: 0.72, inEurope: true, subregions: ['Holland', 'Brabant', 'Friesland'] },
  '056': { iso: '056', name: 'Belgium', shortName: 'Belgium', continent: 'Europe', capital: 'Brussels', color: '#B89B3D', popMillions: 11.7, gdpWeight: 0.64, inEurope: true, subregions: ['Flanders', 'Wallonia'] },
  '756': { iso: '756', name: 'Switzerland', shortName: 'Switzerland', continent: 'Europe', capital: 'Bern', color: '#B54040', popMillions: 8.8, gdpWeight: 0.78, inEurope: true, subregions: ['Bern', 'Zürich', 'Geneva'] },
  '040': { iso: '040', name: 'Austria', shortName: 'Austria', continent: 'Europe', capital: 'Vienna', color: '#B85458', popMillions: 9.1, gdpWeight: 0.62, inEurope: true, subregions: ['Vienna', 'Tyrol', 'Styria'] },
  '203': { iso: '203', name: 'Czechia', shortName: 'Czechia', continent: 'Europe', capital: 'Prague', color: '#5373B5', popMillions: 10.8, gdpWeight: 0.56, inEurope: true, subregions: ['Bohemia', 'Moravia'] },
  '703': { iso: '703', name: 'Slovakia', shortName: 'Slovakia', continent: 'Europe', capital: 'Bratislava', color: '#6182BA', popMillions: 5.4, gdpWeight: 0.44, inEurope: true, subregions: ['Bratislava', 'Košice'] },
  '348': { iso: '348', name: 'Hungary', shortName: 'Hungary', continent: 'Europe', capital: 'Budapest', color: '#4B8A5C', popMillions: 9.6, gdpWeight: 0.48, inEurope: true, subregions: ['Budapest', 'Transdanubia', 'Alföld'] },
  '642': {
    iso: '642', name: 'Romania', shortName: 'Romania', continent: 'Europe', capital: 'Bucharest',
    color: '#C7A040', popMillions: 19, gdpWeight: 0.48, inEurope: true,
    subregions: ['Wallachia', 'Transylvania', 'Moldavia', 'Dobruja', 'Banat'],
  },
  '100': { iso: '100', name: 'Bulgaria', shortName: 'Bulgaria', continent: 'Europe', capital: 'Sofia', color: '#5A9469', popMillions: 6.5, gdpWeight: 0.4, inEurope: true, subregions: ['Sofia', 'Thrace', 'Moesia'] },
  '300': {
    iso: '300', name: 'Greece', shortName: 'Greece', continent: 'Europe', capital: 'Athens',
    color: '#4682C7', popMillions: 10.4, gdpWeight: 0.5, inEurope: true,
    subregions: ['Attica', 'Macedonia', 'Peloponnese', 'Thessaly', 'Crete', 'Thrace'],
  },
  '688': { iso: '688', name: 'Serbia', shortName: 'Serbia', continent: 'Europe', capital: 'Belgrade', color: '#8F5963', popMillions: 6.6, gdpWeight: 0.4, inEurope: true, subregions: ['Belgrade', 'Vojvodina', 'Niš'] },
  '191': { iso: '191', name: 'Croatia', shortName: 'Croatia', continent: 'Europe', capital: 'Zagreb', color: '#4D7DB8', popMillions: 3.9, gdpWeight: 0.42, inEurope: true, subregions: ['Zagreb', 'Dalmatia', 'Slavonia'] },
  '752': {
    iso: '752', name: 'Sweden', shortName: 'Sweden', continent: 'Europe', capital: 'Stockholm',
    color: '#3D78B5', popMillions: 10.5, gdpWeight: 0.68, isMajor: true, inEurope: true,
    subregions: ['Stockholm', 'Skåne', 'Gothenburg', 'Uppland', 'Norrland', 'Lappland', 'Dalarna', 'Småland'],
  },
  '578': {
    iso: '578', name: 'Norway', shortName: 'Norway', continent: 'Europe', capital: 'Oslo',
    color: '#9C4B52', popMillions: 5.5, gdpWeight: 0.7, inEurope: true,
    subregions: ['Oslo', 'Bergen', 'Trøndelag', 'Nordland', 'Finnmark', 'Stavanger'],
  },
  '246': {
    iso: '246', name: 'Finland', shortName: 'Finland', continent: 'Europe', capital: 'Helsinki',
    color: '#5F84B5', popMillions: 5.6, gdpWeight: 0.62, inEurope: true,
    subregions: ['Uusimaa', 'Ostrobothnia', 'Savonia', 'Lapland', 'Karelia', 'Turku'],
  },
  '208': { iso: '208', name: 'Denmark', shortName: 'Denmark', continent: 'Europe', capital: 'Copenhagen', color: '#BA4C54', popMillions: 5.9, gdpWeight: 0.66, inEurope: true, subregions: ['Zealand', 'Jutland'] },
  '352': { iso: '352', name: 'Iceland', shortName: 'Iceland', continent: 'Europe', capital: 'Reykjavík', color: '#5A96BA', popMillions: 0.4, gdpWeight: 0.48, inEurope: true, subregions: ['Reykjavík', 'Akureyri'] },
  '112': {
    iso: '112', name: 'Belarus', shortName: 'Belarus', continent: 'Europe', capital: 'Minsk',
    color: '#4F8762', popMillions: 9.2, gdpWeight: 0.38, inEurope: true,
    subregions: ['Minsk', 'Gomel', 'Brest', 'Grodno', 'Vitebsk'],
  },
  '440': { iso: '440', name: 'Lithuania', shortName: 'Lithuania', continent: 'Europe', capital: 'Vilnius', color: '#B59843', popMillions: 2.8, gdpWeight: 0.42, inEurope: true, subregions: ['Vilnius', 'Samogitia'] },
  '428': { iso: '428', name: 'Latvia', shortName: 'Latvia', continent: 'Europe', capital: 'Riga', color: '#8C434F', popMillions: 1.9, gdpWeight: 0.38, inEurope: true, subregions: ['Riga', 'Courland'] },
  '233': { iso: '233', name: 'Estonia', shortName: 'Estonia', continent: 'Europe', capital: 'Tallinn', color: '#4B789E', popMillions: 1.4, gdpWeight: 0.4, inEurope: true, subregions: ['Tallinn', 'Tartu'] },
  '008': { iso: '008', name: 'Albania', shortName: 'Albania', continent: 'Europe', capital: 'Tirana', color: '#A34040', popMillions: 2.8, gdpWeight: 0.3, inEurope: true, subregions: ['Tirana', 'Shkodër'] },
  '705': { iso: '705', name: 'Slovenia', shortName: 'Slovenia', continent: 'Europe', capital: 'Ljubljana', color: '#5882B0', popMillions: 2.1, gdpWeight: 0.46, inEurope: true, subregions: ['Ljubljana'] },
  '070': { iso: '070', name: 'Bosnia & Herz.', shortName: 'Bosnia', continent: 'Europe', capital: 'Sarajevo', color: '#4A6FA5', popMillions: 3.2, gdpWeight: 0.3, inEurope: true, subregions: ['Sarajevo', 'Banja Luka'] },
  '498': { iso: '498', name: 'Moldova', shortName: 'Moldova', continent: 'Europe', capital: 'Chișinău', color: '#7D9E4A', popMillions: 2.6, gdpWeight: 0.28, inEurope: true, subregions: ['Chișinău'] },
  '807': { iso: '807', name: 'North Macedonia', shortName: 'N. Macedonia', continent: 'Europe', capital: 'Skopje', color: '#C46C3B', popMillions: 1.8, gdpWeight: 0.3, inEurope: true, subregions: ['Skopje'] },
  '499': { iso: '499', name: 'Montenegro', shortName: 'Montenegro', continent: 'Europe', capital: 'Podgorica', color: '#9E5440', popMillions: 0.6, gdpWeight: 0.32, inEurope: true, subregions: ['Podgorica'] },

  // === EURASIA & ASIA ===
  '643': {
    iso: '643', name: 'Russia', shortName: 'Russia', continent: 'Europe/Asia', capital: 'Moscow',
    color: '#4F7A61', popMillions: 144, gdpWeight: 0.78, isMajor: true, inAsia: true, inEurope: true,
    subregions: ['Moscow', 'St. Petersburg', 'Ural', 'Siberia', 'Volga', 'Caucasus', 'Karelia', 'Arkhangelsk', 'Novosibirsk', 'Irkutsk', 'Yakutia', 'Krasnoyarsk', 'Primorye', 'Kamchatka', 'Omsk', 'Perm', 'Saratov', 'Rostov', 'Murmansk', 'Kazan', 'Samara', 'Taimyr', 'Chukotka', 'Magadan', 'Khabarovsk', 'Amur', 'Buryatia', 'Altai', 'Yamal', 'Tomsk', 'Komi', 'Smolensk', 'Kursk', 'Voronezh', 'Astrakhan', 'Kaliningrad', 'Sakhalin', 'Tyumen', 'Surgut', 'Baikal'],
  },
  '792': {
    iso: '792', name: 'Turkey', shortName: 'Turkey', continent: 'Asia/Europe', capital: 'Ankara',
    color: '#C74C4E', popMillions: 85, gdpWeight: 0.6, isMajor: true, inAsia: true, inEurope: true,
    subregions: ['Anatolia', 'Istanbul', 'Izmir', 'Pontus', 'Cilicia', 'Kurdistan', 'Thrace', 'Cappadocia', 'Erzurum', 'Antalya'],
  },
  '156': {
    iso: '156', name: 'China', shortName: 'China', continent: 'Asia', capital: 'Beijing',
    color: '#B84744', popMillions: 1410, gdpWeight: 0.96, isMajor: true, inAsia: true,
    subregions: ['Beijing', 'Shanghai', 'Guangdong', 'Sichuan', 'Xinjiang', 'Tibet', 'Manchuria', 'Inner Mongolia', 'Shandong', 'Hubei', 'Henan', 'Yunnan', 'Fujian', 'Zhejiang', 'Qinghai', 'Gansu', 'Shaanxi', 'Hunan', 'Jiangsu', 'Anhui', 'Hebei', 'Guangxi', 'Heilongjiang', 'Jilin', 'Liaoning', 'Jiangxi', 'Guizhou', 'Shanxi', 'Hainan'],
  },
  '356': {
    iso: '356', name: 'India', shortName: 'India', continent: 'Asia', capital: 'New Delhi',
    color: '#D47F35', popMillions: 1428, gdpWeight: 0.82, isMajor: true, inAsia: true,
    subregions: ['Delhi', 'Maharashtra', 'Bengal', 'Uttar Pradesh', 'Gujarat', 'Rajasthan', 'Punjab', 'Tamil Nadu', 'Karnataka', 'Andhra', 'Kerala', 'Madhya', 'Bihar', 'Odisha', 'Assam', 'Kashmir', 'Deccan', 'Telangana', 'Jharkhand', 'Chhattisgarh', 'Uttarakhand'],
  },
  '586': {
    iso: '586', name: 'Pakistan', shortName: 'Pakistan', continent: 'Asia', capital: 'Islamabad',
    color: '#3E8758', popMillions: 240, gdpWeight: 0.44, isMajor: true, inAsia: true,
    subregions: ['Punjab', 'Sindh', 'Balochistan', 'Khyber', 'Islamabad', 'Gilgit', 'Multan', 'Lahore', 'Karachi'],
  },
  '392': {
    iso: '392', name: 'Japan', shortName: 'Japan', continent: 'Asia', capital: 'Tokyo',
    color: '#C75878', popMillions: 124, gdpWeight: 0.88, isMajor: true, inAsia: true,
    subregions: ['Kanto', 'Kansai', 'Hokkaido', 'Tohoku', 'Kyushu', 'Chubu', 'Shikoku', 'Chugoku'],
  },
  '410': {
    iso: '410', name: 'South Korea', shortName: 'S. Korea', continent: 'Asia', capital: 'Seoul',
    color: '#4674B8', popMillions: 52, gdpWeight: 0.78, isMajor: true, inAsia: true,
    subregions: ['Seoul', 'Busan', 'Gyeongsang', 'Jeolla'],
  },
  '408': {
    iso: '408', name: 'North Korea', shortName: 'N. Korea', continent: 'Asia', capital: 'Pyongyang',
    color: '#8F3E48', popMillions: 26, gdpWeight: 0.3, inAsia: true,
    subregions: ['Pyongyang', 'Hamgyong', 'Kangwon'],
  },
  '364': {
    iso: '364', name: 'Iran', shortName: 'Iran', continent: 'Asia', capital: 'Tehran',
    color: '#5C9178', popMillions: 89, gdpWeight: 0.52, isMajor: true, inAsia: true,
    subregions: ['Tehran', 'Fars', 'Khorasan', 'Azerbaijan', 'Khuzestan', 'Isfahan', 'Kerman', 'Sistan', 'Mazandaran', 'Hormozgan'],
  },
  '682': {
    iso: '682', name: 'Saudi Arabia', shortName: 'Saudi Arabia', continent: 'Asia', capital: 'Riyadh',
    color: '#3B8F5F', popMillions: 36, gdpWeight: 0.68, isMajor: true, inAsia: true,
    subregions: ['Riyadh', 'Hejaz', 'Eastern Province', 'Najd', 'Asir', 'Rub al-Khali', 'Tabuk', 'Medina', 'Hail'],
  },
  '368': {
    iso: '368', name: 'Iraq', shortName: 'Iraq', continent: 'Asia', capital: 'Baghdad',
    color: '#94784E', popMillions: 45, gdpWeight: 0.42, inAsia: true,
    subregions: ['Baghdad', 'Basra', 'Mosul', 'Kurdistan', 'Anbar'],
  },
  '398': {
    iso: '398', name: 'Kazakhstan', shortName: 'Kazakhstan', continent: 'Asia', capital: 'Astana',
    color: '#4AA1B8', popMillions: 20, gdpWeight: 0.5, isMajor: true, inAsia: true,
    subregions: ['Astana', 'Almaty', 'Atyrau', 'Karaganda', 'Aktobe', 'Turkistan', 'Pavlodar', 'Semey', 'Mangystau', 'Kostanay', 'Akmola'],
  },
  '496': {
    iso: '496', name: 'Mongolia', shortName: 'Mongolia', continent: 'Asia', capital: 'Ulaanbaatar',
    color: '#4A6FA5', popMillions: 3.4, gdpWeight: 0.3, inAsia: true,
    subregions: ['Ulaanbaatar', 'Gobi', 'Khangai', 'Dornod', 'Altai', 'Khovd'],
  },
  '004': {
    iso: '004', name: 'Afghanistan', shortName: 'Afghanistan', continent: 'Asia', capital: 'Kabul',
    color: '#8E674F', popMillions: 42, gdpWeight: 0.25, inAsia: true,
    subregions: ['Kabul', 'Kandahar', 'Herat', 'Balkh', 'Badakhshan'],
  },
  '050': {
    iso: '050', name: 'Bangladesh', shortName: 'Bangladesh', continent: 'Asia', capital: 'Dhaka',
    color: '#3D8262', popMillions: 172, gdpWeight: 0.42, inAsia: true,
    subregions: ['Dhaka', 'Chittagong', 'Sylhet'],
  },
  '104': {
    iso: '104', name: 'Myanmar', shortName: 'Myanmar', continent: 'Asia', capital: 'Naypyidaw',
    color: '#B5893D', popMillions: 54, gdpWeight: 0.32, inAsia: true,
    subregions: ['Yangon', 'Mandalay', 'Shan', 'Kachin', 'Rakhine', 'Irrawaddy'],
  },
  '764': {
    iso: '764', name: 'Thailand', shortName: 'Thailand', continent: 'Asia', capital: 'Bangkok',
    color: '#7660A8', popMillions: 72, gdpWeight: 0.54, inAsia: true,
    subregions: ['Bangkok', 'Chiang Mai', 'Isan', 'Chonburi', 'Southern Siam'],
  },
  '704': {
    iso: '704', name: 'Vietnam', shortName: 'Vietnam', continent: 'Asia', capital: 'Hanoi',
    color: '#BA4848', popMillions: 100, gdpWeight: 0.52, inAsia: true,
    subregions: ['Hanoi', 'Saigon', 'Central Highlands', 'Da Nang', 'Mekong'],
  },
  '360': {
    iso: '360', name: 'Indonesia', shortName: 'Indonesia', continent: 'Asia', capital: 'Jakarta',
    color: '#C25B4A', popMillions: 278, gdpWeight: 0.64, isMajor: true, inAsia: true,
    subregions: ['Java', 'Sumatra', 'Kalimantan', 'Sulawesi', 'Papua', 'Bali', 'Maluku', 'Aceh', 'Riau', 'Timor'],
  },
  '608': {
    iso: '608', name: 'Philippines', shortName: 'Philippines', continent: 'Asia', capital: 'Manila',
    color: '#4674B8', popMillions: 117, gdpWeight: 0.48, inAsia: true,
    subregions: ['Luzon', 'Visayas', 'Mindanao', 'Palawan'],
  },
  '458': {
    iso: '458', name: 'Malaysia', shortName: 'Malaysia', continent: 'Asia', capital: 'Kuala Lumpur',
    color: '#3B6E9C', popMillions: 34, gdpWeight: 0.56, inAsia: true,
    subregions: ['Malaya', 'Sarawak', 'Sabah'],
  },
  '158': { iso: '158', name: 'Taiwan', shortName: 'Taiwan', continent: 'Asia', capital: 'Taipei', color: '#4B8FB8', popMillions: 23, gdpWeight: 0.72, inAsia: true, subregions: ['Taipei', 'Kaohsiung'] },
  '144': { iso: '144', name: 'Sri Lanka', shortName: 'Sri Lanka', continent: 'Asia', capital: 'Colombo', color: '#B06A40', popMillions: 22, gdpWeight: 0.36, inAsia: true, subregions: ['Colombo', 'Kandy'] },
  '524': { iso: '524', name: 'Nepal', shortName: 'Nepal', continent: 'Asia', capital: 'Kathmandu', color: '#9E4858', popMillions: 31, gdpWeight: 0.28, inAsia: true, subregions: ['Kathmandu', 'Mustang'] },
  '860': { iso: '860', name: 'Uzbekistan', shortName: 'Uzbekistan', continent: 'Asia', capital: 'Tashkent', color: '#3E8F9C', popMillions: 36, gdpWeight: 0.38, inAsia: true, subregions: ['Tashkent', 'Samarkand', 'Bukhara', 'Karakalpakstan'] },
  '795': { iso: '795', name: 'Turkmenistan', shortName: 'Turkmenistan', continent: 'Asia', capital: 'Ashgabat', color: '#4E8F64', popMillions: 6.5, gdpWeight: 0.34, inAsia: true, subregions: ['Ashgabat', 'Karakum', 'Mary'] },
  '417': { iso: '417', name: 'Kyrgyzstan', shortName: 'Kyrgyzstan', continent: 'Asia', capital: 'Bishkek', color: '#A34E42', popMillions: 7, gdpWeight: 0.28, inAsia: true, subregions: ['Bishkek', 'Osh'] },
  '762': { iso: '762', name: 'Tajikistan', shortName: 'Tajikistan', continent: 'Asia', capital: 'Dushanbe', color: '#877248', popMillions: 10, gdpWeight: 0.26, inAsia: true, subregions: ['Dushanbe', 'Pamir'] },
  '760': { iso: '760', name: 'Syria', shortName: 'Syria', continent: 'Asia', capital: 'Damascus', color: '#7D6856', popMillions: 22, gdpWeight: 0.28, inAsia: true, inEurope: true, subregions: ['Damascus', 'Aleppo', 'Palmyra'] },
  '400': { iso: '400', name: 'Jordan', shortName: 'Jordan', continent: 'Asia', capital: 'Amman', color: '#9C7B52', popMillions: 11, gdpWeight: 0.36, inAsia: true, subregions: ['Amman', 'Petra'] },
  '376': { iso: '376', name: 'Israel', shortName: 'Israel', continent: 'Asia', capital: 'Jerusalem', color: '#3E72B5', popMillions: 9.8, gdpWeight: 0.72, inAsia: true, subregions: ['Jerusalem', 'Tel Aviv'] },
  '887': { iso: '887', name: 'Yemen', shortName: 'Yemen', continent: 'Asia', capital: 'Sanaa', color: '#9C5C48', popMillions: 34, gdpWeight: 0.24, inAsia: true, subregions: ['Sanaa', 'Aden', 'Hadhramaut'] },
  '512': { iso: '512', name: 'Oman', shortName: 'Oman', continent: 'Asia', capital: 'Muscat', color: '#A8584F', popMillions: 4.6, gdpWeight: 0.48, inAsia: true, subregions: ['Muscat', 'Dhofar'] },
  '784': { iso: '784', name: 'United Arab Emirates', shortName: 'UAE', continent: 'Asia', capital: 'Abu Dhabi', color: '#469170', popMillions: 10, gdpWeight: 0.76, inAsia: true, subregions: ['Abu Dhabi', 'Dubai'] },
  '116': { iso: '116', name: 'Cambodia', shortName: 'Cambodia', continent: 'Asia', capital: 'Phnom Penh', color: '#4B649E', popMillions: 17, gdpWeight: 0.3, inAsia: true, subregions: ['Phnom Penh', 'Angkor'] },
  '418': { iso: '418', name: 'Laos', shortName: 'Laos', continent: 'Asia', capital: 'Vientiane', color: '#7D4E70', popMillions: 7.6, gdpWeight: 0.28, inAsia: true, subregions: ['Vientiane', 'Luang Prabang'] },
  '031': { iso: '031', name: 'Azerbaijan', shortName: 'Azerbaijan', continent: 'Asia/Europe', capital: 'Baku', color: '#3E8CA3', popMillions: 10, gdpWeight: 0.42, inAsia: true, inEurope: true, subregions: ['Baku', 'Ganja'] },
  '268': { iso: '268', name: 'Georgia', shortName: 'Georgia', continent: 'Europe/Asia', capital: 'Tbilisi', color: '#B05858', popMillions: 3.7, gdpWeight: 0.36, inAsia: true, inEurope: true, subregions: ['Tbilisi', 'Batumi'] },
  '051': { iso: '051', name: 'Armenia', shortName: 'Armenia', continent: 'Asia/Europe', capital: 'Yerevan', color: '#B57040', popMillions: 2.8, gdpWeight: 0.34, inAsia: true, inEurope: true, subregions: ['Yerevan'] },
  '414': { iso: '414', name: 'Kuwait', shortName: 'Kuwait', continent: 'Asia', capital: 'Kuwait City', color: '#4A9C78', popMillions: 4.3, gdpWeight: 0.65, inAsia: true, subregions: ['Kuwait City'] },
  '634': { iso: '634', name: 'Qatar', shortName: 'Qatar', continent: 'Asia', capital: 'Doha', color: '#8C3F5A', popMillions: 2.7, gdpWeight: 0.72, inAsia: true, subregions: ['Doha'] },
  '702': { iso: '702', name: 'Singapore', shortName: 'Singapore', continent: 'Asia', capital: 'Singapore', color: '#BA4C5A', popMillions: 5.9, gdpWeight: 0.85, inAsia: true, subregions: ['Singapore'] },
  '422': { iso: '422', name: 'Lebanon', shortName: 'Lebanon', continent: 'Asia', capital: 'Beirut', color: '#A35C54', popMillions: 5.5, gdpWeight: 0.34, inAsia: true, subregions: ['Beirut'] },
  '064': { iso: '064', name: 'Bhutan', shortName: 'Bhutan', continent: 'Asia', capital: 'Thimphu', color: '#C48E3D', popMillions: 0.8, gdpWeight: 0.3, inAsia: true, subregions: ['Thimphu'] },

  // === AFRICA ===
  '818': {
    iso: '818', name: 'Egypt', shortName: 'Egypt', continent: 'Africa', capital: 'Cairo',
    color: '#C79F42', popMillions: 112, gdpWeight: 0.52, isMajor: true, inAsia: true, inEurope: true,
    subregions: ['Cairo', 'Alexandria', 'Sinai', 'Upper Egypt', 'Aswan', 'Western Desert', 'Suez'],
  },
  '012': {
    iso: '012', name: 'Algeria', shortName: 'Algeria', continent: 'Africa', capital: 'Algiers',
    color: '#3F8E65', popMillions: 46, gdpWeight: 0.44, inEurope: true,
    subregions: ['Algiers', 'Oran', 'Constantine', 'Ahaggar', 'Tamanrasset', 'Sahara', 'Tindouf', 'Ouargla'],
  },
  '504': {
    iso: '504', name: 'Morocco', shortName: 'Morocco', continent: 'Africa', capital: 'Rabat',
    color: '#A84848', popMillions: 38, gdpWeight: 0.44, inEurope: true,
    subregions: ['Rabat', 'Casablanca', 'Marrakesh', 'Fez', 'Atlas'],
  },
  '788': { iso: '788', name: 'Tunisia', shortName: 'Tunisia', continent: 'Africa', capital: 'Tunis', color: '#BA544C', popMillions: 12.5, gdpWeight: 0.38, inEurope: true, subregions: ['Tunis', 'Sfax'] },
  '434': {
    iso: '434', name: 'Libya', shortName: 'Libya', continent: 'Africa', capital: 'Tripoli',
    color: '#738E6B', popMillions: 7, gdpWeight: 0.38, inEurope: true,
    subregions: ['Tripolitania', 'Cyrenaica', 'Fezzan', 'Sirte', 'Kufra'],
  },
  '566': {
    iso: '566', name: 'Nigeria', shortName: 'Nigeria', continent: 'Africa', capital: 'Abuja',
    color: '#348F58', popMillions: 223, gdpWeight: 0.5, isMajor: true,
    subregions: ['Lagos', 'Abuja', 'Kano', 'Niger Delta', 'Borno', 'Kaduna', 'Enugu'],
  },
  '231': {
    iso: '231', name: 'Ethiopia', shortName: 'Ethiopia', continent: 'Africa', capital: 'Addis Ababa',
    color: '#8C9E42', popMillions: 126, gdpWeight: 0.36, isMajor: true,
    subregions: ['Addis Ababa', 'Amhara', 'Oromia', 'Tigray', 'Ogaden', 'Sidama'],
  },
  '710': {
    iso: '710', name: 'South Africa', shortName: 'S. Africa', continent: 'Africa', capital: 'Pretoria',
    color: '#3C8568', popMillions: 60, gdpWeight: 0.56, isMajor: true,
    subregions: ['Transvaal', 'Cape Town', 'Natal', 'Free State', 'Karoo', 'Limpopo', 'Northern Cape'],
  },
  '180': {
    iso: '180', name: 'DR Congo', shortName: 'DR Congo', continent: 'Africa', capital: 'Kinshasa',
    color: '#467FB5', popMillions: 102, gdpWeight: 0.34,
    subregions: ['Kinshasa', 'Katanga', 'Kivu', 'Kasai', 'Equateur', 'Orientale', 'Bandundu', 'Bas-Congo'],
  },
  '729': {
    iso: '729', name: 'Sudan', shortName: 'Sudan', continent: 'Africa', capital: 'Khartoum',
    color: '#A87C4F', popMillions: 48, gdpWeight: 0.3,
    subregions: ['Khartoum', 'Darfur', 'Kordofan', 'Red Sea', 'Nubia', 'Blue Nile'],
  },
  '404': { iso: '404', name: 'Kenya', shortName: 'Kenya', continent: 'Africa', capital: 'Nairobi', color: '#8A4B4B', popMillions: 55, gdpWeight: 0.4, subregions: ['Nairobi', 'Mombasa', 'Rift Valley', 'Turkana'] },
  '834': { iso: '834', name: 'Tanzania', shortName: 'Tanzania', continent: 'Africa', capital: 'Dodoma', color: '#46917E', popMillions: 67, gdpWeight: 0.36, subregions: ['Dar es Salaam', 'Dodoma', 'Serengeti', 'Mwanza'] },
  '024': { iso: '024', name: 'Angola', shortName: 'Angola', continent: 'Africa', capital: 'Luanda', color: '#9E4848', popMillions: 36, gdpWeight: 0.38, subregions: ['Luanda', 'Benguela', 'Huambo', 'Moxico', 'Cunene'] },
  '508': { iso: '508', name: 'Mozambique', shortName: 'Mozambique', continent: 'Africa', capital: 'Maputo', color: '#B08F3F', popMillions: 34, gdpWeight: 0.3, subregions: ['Maputo', 'Beira', 'Nampula', 'Tete'] },
  '450': { iso: '450', name: 'Madagascar', shortName: 'Madagascar', continent: 'Africa', capital: 'Antananarivo', color: '#B86A54', popMillions: 30, gdpWeight: 0.28, subregions: ['Antananarivo', 'Toamasina', 'Toliara', 'Mahajanga'] },
  '288': { iso: '288', name: 'Ghana', shortName: 'Ghana', continent: 'Africa', capital: 'Accra', color: '#C29A38', popMillions: 34, gdpWeight: 0.36, subregions: ['Accra', 'Ashanti'] },
  '516': { iso: '516', name: 'Namibia', shortName: 'Namibia', continent: 'Africa', capital: 'Windhoek', color: '#7D99B5', popMillions: 2.6, gdpWeight: 0.34, subregions: ['Windhoek', 'Namib', 'Kalahari'] },
  '072': { iso: '072', name: 'Botswana', shortName: 'Botswana', continent: 'Africa', capital: 'Gaborone', color: '#589EC4', popMillions: 2.6, gdpWeight: 0.38, subregions: ['Gaborone', 'Okavango'] },
  '716': { iso: '716', name: 'Zimbabwe', shortName: 'Zimbabwe', continent: 'Africa', capital: 'Harare', color: '#9E8540', popMillions: 16, gdpWeight: 0.28, subregions: ['Harare', 'Bulawayo'] },
  '894': { iso: '894', name: 'Zambia', shortName: 'Zambia', continent: 'Africa', capital: 'Lusaka', color: '#4B8258', popMillions: 20, gdpWeight: 0.3, subregions: ['Lusaka', 'Copperbelt', 'Barotseland'] },
  '148': { iso: '148', name: 'Chad', shortName: 'Chad', continent: 'Africa', capital: 'N\'Djamena', color: '#947850', popMillions: 18, gdpWeight: 0.24, subregions: ['N\'Djamena', 'Tibesti', 'Borkou', 'Wadai'] },
  '466': { iso: '466', name: 'Mali', shortName: 'Mali', continent: 'Africa', capital: 'Bamako', color: '#B08F42', popMillions: 23, gdpWeight: 0.26, subregions: ['Bamako', 'Timbuktu', 'Gao', 'Azawad'] },
  '562': { iso: '562', name: 'Niger', shortName: 'Niger', continent: 'Africa', capital: 'Niamey', color: '#BD7B42', popMillions: 27, gdpWeight: 0.24, subregions: ['Niamey', 'Agadez', 'Zinder', 'Diffa'] },
  '478': { iso: '478', name: 'Mauritania', shortName: 'Mauritania', continent: 'Africa', capital: 'Nouakchott', color: '#A38B5A', popMillions: 4.8, gdpWeight: 0.26, subregions: ['Nouakchott', 'Adrar', 'Hodh'] },
  '706': { iso: '706', name: 'Somalia', shortName: 'Somalia', continent: 'Africa', capital: 'Mogadishu', color: '#4B89B5', popMillions: 18, gdpWeight: 0.22, subregions: ['Mogadishu', 'Hargeisa', 'Puntland'] },
  '120': { iso: '120', name: 'Cameroon', shortName: 'Cameroon', continent: 'Africa', capital: 'Yaoundé', color: '#589458', popMillions: 28, gdpWeight: 0.32, subregions: ['Yaoundé', 'Douala', 'Adamawa'] },

  // === OCEANIA ===
  '036': {
    iso: '036', name: 'Australia', shortName: 'Australia', continent: 'Oceania', capital: 'Canberra',
    color: '#C78A40', popMillions: 26, gdpWeight: 0.8, isMajor: true,
    subregions: ['New South Wales', 'Victoria', 'Queensland', 'Western Australia', 'South Australia', 'Northern Territory', 'Tasmania', 'Outback', 'Pilbara', 'Kimberley', 'Arnhem', 'Nullarbor', 'Cape York', 'Gippsland'],
  },
  '554': {
    iso: '554', name: 'New Zealand', shortName: 'New Zealand', continent: 'Oceania', capital: 'Wellington',
    color: '#46829E', popMillions: 5.2, gdpWeight: 0.65,
    subregions: ['Auckland', 'Wellington', 'Canterbury', 'Otago'],
  },
  '598': {
    iso: '598', name: 'Papua New Guinea', shortName: 'PNG', continent: 'Oceania', capital: 'Port Moresby',
    color: '#8E6846', popMillions: 10, gdpWeight: 0.28,
    subregions: ['Port Moresby', 'Highlands', 'Sepik'],
  },
  '304': {
    iso: '304', name: 'Greenland', shortName: 'Greenland', continent: 'North America', capital: 'Nuuk',
    color: '#7A99B0', popMillions: 0.06, gdpWeight: 0.3,
    subregions: ['Nuuk', 'Disko', 'Scoresby', 'Thule', 'Peary Land'],
  },
};

const PALETTE_POOL = [
  '#4A7CB5', '#B85454', '#469668', '#C49A3E', '#7A62A8', '#3E949E',
  '#B87440', '#5E8A58', '#A35476', '#56789E', '#8F8046', '#4E828A',
  '#A6634B', '#58947C', '#7D6AA6', '#B06A54', '#4C89B0', '#87964E',
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getCountryMetadata(iso: string, fallbackName?: string): CountryMetadata {
  const padded = String(iso || '').padStart(3, '0');
  if (COUNTRIES[padded]) return COUNTRIES[padded];

  const name = fallbackName?.trim() || `Territory ${padded}`;
  const h = hashString(name);
  return {
    iso: padded || `X${h % 999}`,
    name,
    shortName: name.length > 14 ? name.slice(0, 12) + '…' : name,
    continent: 'World',
    capital: name,
    color: PALETTE_POOL[h % PALETTE_POOL.length],
    popMillions: 4 + (h % 28),
    gdpWeight: 0.3 + ((h % 35) / 100),
    subregions: [name, `${name} North`, `${name} South`, `${name} East`, `${name} West`],
  };
}

export function darkenHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, Math.floor(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.floor(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.floor(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 100,
    parseInt(clean.slice(2, 4), 16) || 120,
    parseInt(clean.slice(4, 6), 16) || 140,
  ];
}

export const PROCEDURAL_REALM_NAMES = [
  'Aurelia', 'Valoria', 'Kestrelia', 'Solara', 'Thalassia', 'Borealis',
  'Veridia', 'Oakhaven', 'Drakoria', 'Calderon', 'Cygnus', 'Meridia',
  'Nordmark', 'Aethelgard', 'Sable', 'Helios', 'Khorasan', 'Vespera',
  'Arkania', 'Riven', 'Lumina', 'Ironhold', 'Almaris', 'Osteria',
  'Talon', 'Novara', 'Brackish', 'Cascadia', 'Eryndor', 'Thornwall',
  'Silvara', 'Zephyria', 'Morrow', 'Valkyr', 'Caledon', 'Corvath',
];
