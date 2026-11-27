"""The countries behind the artwork screen saver (gallery.py).

FEATURED get a row of their own in the TV's menu and hand-picked search words. Every other country is under
"All Countries" and is searched by its name and capital. A section with too few good pictures is simply not shown.
"""

# region -> [country id, ...] in menu order
REGIONS = [
    ("North America", ["us", "canada", "mexico"]),
    ("South America", ["brazil", "peru", "argentina"]),
    ("Europe", ["italy", "france", "greece"]),
    ("Africa", ["egypt", "nigeria", "ethiopia"]),
    ("Middle East", ["iran", "turkey", "iraq"]),
    ("Asia", ["china", "india", "bangladesh", "japan"]),
    ("Oceania", ["australia", "new-zealand"]),
]

# museum: how the museums name the place. old: "Ancient" means made up to this year (later where the old world of that
# region runs later). wider: a larger region whose art is added to the art sections and always labelled as that.
FEATURED = {
    "us": {"name": "America", "search": "United States", "museum": ["United States", "America"], "old": 1500,
           "places": ["Statue of Liberty", "Golden Gate Bridge", "Lincoln Memorial", "Brooklyn Bridge", "Mount Rushmore", "United States Capitol", "Mesa Verde"],
           "nature": ["Grand Canyon", "Yosemite", "Yellowstone", "Zion National Park", "Monument Valley", "Grand Teton", "Antelope Canyon"],
           "cities": ["New York City", "Chicago", "San Francisco", "Los Angeles", "Seattle"]},
    "canada": {"name": "Canada", "museum": ["Canada"], "old": 1500,
               "places": ["Parliament Hill", "Chateau Frontenac", "CN Tower", "Notre-Dame Basilica Montreal", "Butchart Gardens", "Peggys Cove"],
               "nature": ["Banff", "Moraine Lake", "Lake Louise", "Jasper National Park", "Niagara Falls", "Yoho National Park"],
               "cities": ["Toronto", "Vancouver", "Montreal", "Quebec City", "Calgary", "Ottawa"]},
    "mexico": {"name": "Mexico", "museum": ["Mexico"], "old": 1521,
               "places": ["Chichen Itza", "Teotihuacan", "Palenque", "Uxmal", "Palacio de Bellas Artes", "Monte Alban", "Tulum"],
               "nature": ["Popocatepetl", "Sumidero Canyon", "Copper Canyon", "Baja California landscape", "Hierve el Agua"],
               "cities": ["Mexico City", "Guanajuato", "Oaxaca", "Guadalajara", "Monterrey"]},
    "brazil": {"name": "Brazil", "museum": ["Brazil"], "old": 1500,
               "places": ["Christ the Redeemer", "Brasilia Cathedral", "Ouro Preto", "Pelourinho", "Teatro Amazonas"],
               "nature": ["Iguazu Falls", "Lencois Maranhenses", "Sugarloaf Mountain", "Pantanal", "Chapada Diamantina", "Fernando de Noronha"],
               "cities": ["Rio de Janeiro", "Sao Paulo", "Brasilia", "Salvador Bahia", "Curitiba"]},
    "peru": {"name": "Peru", "museum": ["Peru"], "old": 1532,
             "places": ["Machu Picchu", "Sacsayhuaman", "Chan Chan", "Ollantaytambo", "Cusco Cathedral"],
             "nature": ["Rainbow Mountain Peru", "Huascaran", "Colca Canyon", "Lake Titicaca", "Cordillera Blanca"],
             "cities": ["Lima", "Cusco", "Arequipa"]},
    "argentina": {"name": "Argentina", "museum": ["Argentina"], "old": 1500,
                  "places": ["Teatro Colon", "Casa Rosada", "Recoleta Cemetery", "Obelisco Buenos Aires", "Cueva de las Manos"],
                  "nature": ["Perito Moreno Glacier", "Fitz Roy", "Iguazu Argentina", "Quebrada de Humahuaca", "Nahuel Huapi"],
                  "cities": ["Buenos Aires", "Cordoba Argentina", "Mendoza", "Bariloche", "Ushuaia"]},
    "italy": {"name": "Italy", "museum": ["Italy"], "old": 600,
              "places": ["Colosseum", "Pantheon Rome", "Leaning Tower of Pisa", "Florence Cathedral", "St. Peter's Basilica", "Pompeii", "Milan Cathedral"],
              "nature": ["Dolomites", "Lake Como", "Cinque Terre", "Amalfi Coast", "Val d'Orcia"],
              "cities": ["Rome", "Venice", "Florence", "Milan", "Naples"]},
    "france": {"name": "France", "museum": ["France"], "old": 600,
               "places": ["Eiffel Tower", "Mont Saint-Michel", "Palace of Versailles", "Louvre", "Chateau de Chambord", "Pont du Gard", "Arc de Triomphe"],
               "nature": ["Mont Blanc", "Gorges du Verdon", "Lavender Provence", "Etretat", "Lake Annecy"],
               "cities": ["Paris", "Lyon", "Marseille", "Strasbourg", "Bordeaux"]},
    "greece": {"name": "Greece", "museum": ["Greece"], "old": 600,
               "places": ["Parthenon", "Meteora", "Delphi", "Knossos", "Temple of Poseidon Sounion", "Epidaurus"],
               "nature": ["Santorini", "Navagio", "Mount Olympus Greece", "Vikos Gorge", "Crete landscape"],
               "cities": ["Athens", "Thessaloniki", "Mykonos", "Rhodes", "Chania"]},
    "egypt": {"name": "Egypt", "museum": ["Egypt"], "old": 642,
              "places": ["Pyramids of Giza", "Great Sphinx", "Abu Simbel", "Karnak", "Luxor Temple", "Philae", "Muhammad Ali Mosque"],
              "nature": ["White Desert Egypt", "Nile Aswan", "Siwa Oasis", "Mount Sinai", "Red Sea Egypt"],
              "cities": ["Cairo", "Alexandria", "Luxor", "Aswan"]},
    "nigeria": {"name": "Nigeria", "museum": ["Nigeria"], "old": 1500,
                "places": ["Zuma Rock", "Osun-Osogbo", "Olumo Rock", "Abuja National Mosque", "Sukur"],
                "nature": ["Obudu", "Yankari", "Erin Ijesha waterfall", "Mambilla Plateau", "Gurara"],
                "cities": ["Lagos", "Abuja", "Ibadan", "Kano"]},
    "ethiopia": {"name": "Ethiopia", "museum": ["Ethiopia"], "old": 900,
                 "places": ["Lalibela", "Fasil Ghebbi", "Aksum", "Debre Damo", "Harar Jugol"],
                 "nature": ["Simien Mountains", "Danakil", "Blue Nile Falls", "Dallol", "Bale Mountains"],
                 "cities": ["Addis Ababa", "Gondar", "Mekelle", "Harar"]},
    "iran": {"name": "Iran", "museum": ["Iran", "Persia"], "old": 650,
             "places": ["Persepolis", "Nasir al-Mulk Mosque", "Naqsh-e Jahan Square", "Azadi Tower", "Sheikh Lotfollah Mosque", "Pasargadae"],
             "nature": ["Damavand", "Lut Desert", "Alborz mountains", "Hormuz Island", "Zagros"],
             "cities": ["Tehran", "Isfahan", "Shiraz", "Yazd", "Tabriz"]},
    "turkey": {"name": "Turkey", "museum": ["Turkey"], "old": 600,
               "places": ["Hagia Sophia", "Sultan Ahmed Mosque", "Library of Celsus", "Gobekli Tepe", "Sumela Monastery", "Mount Nemrut"],
               "nature": ["Cappadocia", "Pamukkale", "Oludeniz", "Mount Ararat", "Uzungol"],
               "cities": ["Istanbul", "Ankara", "Izmir", "Antalya"]},
    "iraq": {"name": "Iraq", "museum": ["Iraq", "Mesopotamia"], "old": 650,
             "places": ["Great Ziggurat of Ur", "Ctesiphon", "Citadel of Erbil", "Hatra", "Babylon ruins", "Malwiya minaret"],
             "nature": ["Mesopotamian Marshes", "Kurdistan mountains Iraq", "Tigris Iraq", "Rawanduz"],
             "cities": ["Baghdad", "Erbil", "Basra", "Sulaymaniyah", "Najaf"]},
    "china": {"name": "China", "museum": ["China"], "old": 600,
              "places": ["Great Wall of China", "Forbidden City", "Temple of Heaven", "Potala Palace", "Terracotta Army", "Leshan Giant Buddha", "Summer Palace"],
              "nature": ["Zhangjiajie", "Li River Guilin", "Jiuzhaigou", "Huangshan", "Zhangye Danxia", "Yuanyang rice terraces"],
              "cities": ["Shanghai", "Beijing", "Hong Kong", "Chongqing", "Shenzhen", "Chengdu"]},
    "india": {"name": "India", "museum": ["India"], "old": 600,
              "places": ["Taj Mahal", "Golden Temple Amritsar", "Hawa Mahal", "Hampi", "Qutb Minar", "Meenakshi Temple", "Amber Fort"],
              "nature": ["Pangong Lake", "Kerala backwaters", "Munnar", "Valley of Flowers", "Ladakh landscape", "Western Ghats"],
              "cities": ["Mumbai", "Delhi", "Kolkata", "Jaipur", "Bengaluru", "Varanasi"]},
    "bangladesh": {"name": "Bangladesh", "museum": ["Bangladesh"], "old": 600, "wider": "Bengal",
                   "places": ["Sixty Dome Mosque", "Lalbagh Fort", "Ahsan Manzil", "Somapura Mahavihara", "Kantajew Temple", "Jatiya Sangsad Bhaban", "Puthia Temple"],
                   "nature": ["Sundarbans", "Cox's Bazar", "Sajek Valley", "Ratargul", "Jaflong", "Sreemangal", "Bandarban", "Tanguar Haor"],
                   "cities": ["Dhaka", "Chittagong", "Sylhet", "Rajshahi", "Khulna"]},
    "japan": {"name": "Japan", "museum": ["Japan"], "old": 794,
              "places": ["Fushimi Inari", "Kinkaku-ji", "Himeji Castle", "Todai-ji", "Itsukushima", "Senso-ji", "Matsumoto Castle"],
              "nature": ["Mount Fuji", "Arashiyama bamboo", "Shirakawa-go", "Lake Kawaguchi", "Kamikochi", "Nachi Falls"],
              "cities": ["Tokyo", "Kyoto", "Osaka", "Yokohama", "Sapporo"]},
    "australia": {"name": "Australia", "museum": ["Australia"], "old": 1788,
                  "places": ["Sydney Opera House", "Sydney Harbour Bridge", "Port Arthur Tasmania", "Flinders Street station", "Royal Exhibition Building"],
                  "nature": ["Uluru", "Twelve Apostles", "Great Barrier Reef", "Kakadu", "Blue Mountains Australia", "Cradle Mountain"],
                  "cities": ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide"]},
    "new-zealand": {"name": "New Zealand", "museum": ["New Zealand"], "old": 1642,
                    "places": ["Larnach Castle", "Dunedin Railway Station", "Church of the Good Shepherd Tekapo", "Hobbiton", "Auckland War Memorial Museum"],
                    "nature": ["Milford Sound", "Aoraki Mount Cook", "Lake Wanaka", "Tongariro", "Lake Pukaki", "Fiordland"],
                    "cities": ["Auckland", "Wellington", "Christchurch", "Queenstown", "Dunedin"]},
}

# Everywhere else: name, capital. Searched by those two names.
_OTHERS = """Afghanistan,Kabul;Albania,Tirana;Algeria,Algiers;Andorra,Andorra la Vella;Angola,Luanda;Antigua and Barbuda,Saint John's;
Armenia,Yerevan;Austria,Vienna;Azerbaijan,Baku;Bahamas,Nassau;Bahrain,Manama;Barbados,Bridgetown;Belarus,Minsk;Belgium,Brussels;
Belize,Belmopan;Benin,Porto-Novo;Bhutan,Thimphu;Bolivia,La Paz;Bosnia and Herzegovina,Sarajevo;Botswana,Gaborone;Brunei,Bandar Seri Begawan;
Bulgaria,Sofia;Burkina Faso,Ouagadougou;Burundi,Gitega;Cabo Verde,Praia;Cambodia,Phnom Penh;Cameroon,Yaounde;Central African Republic,Bangui;
Chad,N'Djamena;Chile,Santiago de Chile;Colombia,Bogota;Comoros,Moroni;Costa Rica,San Jose Costa Rica;Croatia,Zagreb;Cuba,Havana;Cyprus,Nicosia;
Czechia,Prague;DR Congo,Kinshasa;Denmark,Copenhagen;Djibouti,Djibouti;Dominica,Roseau;Dominican Republic,Santo Domingo;Ecuador,Quito;
El Salvador,San Salvador;Equatorial Guinea,Malabo;Eritrea,Asmara;Estonia,Tallinn;Eswatini,Mbabane;Fiji,Suva;Finland,Helsinki;Gabon,Libreville;
Gambia,Banjul;Georgia (country),Tbilisi;Germany,Berlin;Ghana,Accra;Grenada,Saint George's Grenada;Guatemala,Guatemala City;Guinea,Conakry;
Guinea-Bissau,Bissau;Guyana,Georgetown Guyana;Haiti,Port-au-Prince;Honduras,Tegucigalpa;Hungary,Budapest;Iceland,Reykjavik;Indonesia,Jakarta;
Ireland,Dublin;Israel,Tel Aviv;Ivory Coast,Abidjan;Jamaica,Kingston Jamaica;Jordan,Amman;Kazakhstan,Astana;Kenya,Nairobi;Kiribati,Tarawa;
Kosovo,Pristina;Kuwait,Kuwait City;Kyrgyzstan,Bishkek;Laos,Vientiane;Latvia,Riga;Lebanon,Beirut;Lesotho,Maseru;Liberia,Monrovia;Libya,Tripoli;
Liechtenstein,Vaduz;Lithuania,Vilnius;Luxembourg,Luxembourg City;Madagascar,Antananarivo;Malawi,Lilongwe;Malaysia,Kuala Lumpur;Maldives,Male Maldives;
Mali,Bamako;Malta,Valletta;Marshall Islands,Majuro;Mauritania,Nouakchott;Mauritius,Port Louis;Micronesia,Palikir;Moldova,Chisinau;Monaco,Monaco;
Mongolia,Ulaanbaatar;Montenegro,Podgorica;Morocco,Rabat;Mozambique,Maputo;Myanmar,Yangon;Namibia,Windhoek;Nauru,Yaren;Nepal,Kathmandu;
Netherlands,Amsterdam;Nicaragua,Managua;Niger,Niamey;North Korea,Pyongyang;North Macedonia,Skopje;Norway,Oslo;Oman,Muscat;Pakistan,Islamabad;
Palau,Ngerulmud;Palestine,Ramallah;Panama,Panama City;Papua New Guinea,Port Moresby;Paraguay,Asuncion;Philippines,Manila;Poland,Warsaw;
Portugal,Lisbon;Qatar,Doha;Republic of the Congo,Brazzaville;Romania,Bucharest;Russia,Moscow;Rwanda,Kigali;Saint Kitts and Nevis,Basseterre;
Saint Lucia,Castries;Saint Vincent and the Grenadines,Kingstown;Samoa,Apia;San Marino,San Marino;Sao Tome and Principe,Sao Tome;
Saudi Arabia,Riyadh;Senegal,Dakar;Serbia,Belgrade;Seychelles,Victoria Seychelles;Sierra Leone,Freetown;Singapore,Singapore;Slovakia,Bratislava;
Slovenia,Ljubljana;Solomon Islands,Honiara;Somalia,Mogadishu;South Africa,Cape Town;South Korea,Seoul;South Sudan,Juba;Spain,Madrid;
Sri Lanka,Colombo;Sudan,Khartoum;Suriname,Paramaribo;Sweden,Stockholm;Switzerland,Bern;Syria,Damascus;Taiwan,Taipei;Tajikistan,Dushanbe;
Tanzania,Dar es Salaam;Thailand,Bangkok;Timor-Leste,Dili;Togo,Lome;Tonga,Nukualofa;Trinidad and Tobago,Port of Spain;Tunisia,Tunis;
Turkmenistan,Ashgabat;Tuvalu,Funafuti;Uganda,Kampala;Ukraine,Kyiv;United Arab Emirates,Dubai;United Kingdom,London;Uruguay,Montevideo;
Uzbekistan,Tashkent;Vanuatu,Port Vila;Vatican City,Vatican;Venezuela,Caracas;Vietnam,Hanoi;Yemen,Sanaa;Zambia,Lusaka;Zimbabwe,Harare"""


def _slug(name):
    return "".join(c if c.isalnum() else "-" for c in name.lower()).strip("-").replace("--", "-")


def _others():
    out = {}
    for pair in _OTHERS.replace("\n", "").split(";"):
        name, capital = pair.split(",")
        plain = name.split(" (")[0]
        out[_slug(plain)] = {"name": plain, "museum": [plain], "old": 600, "capital": capital, "generic": True}
    return out


OTHERS = _others()
ALL = dict(OTHERS, **FEATURED)
