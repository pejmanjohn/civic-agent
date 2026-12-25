import { flat } from "../../site/src/country/help.ts";
import { wordsOf } from "./listen.ts";

/* Words that mean the same kind of thing, in English and Spanish, by how they begin. "He took my keys" and "me quito las
   llaves" become the same few signs, so what alarm.ts learns from one of them holds for the other, and for words that nobody
   wrote down for it. The first group that has a word gets it. */
const GROUPS: [string, RegExp][] = Object.entries({
  self: "i|im|ive|id|ill|me|my|mine|myself|yo|mi|mis|me|conmigo|estoy|tengo|puedo|soy|ando|siento|quiero|necesito",
  us: "we|us|our|were|ours|nos|nosotr[oa]s|estamos|tenemos|podemos",
  he: "he|hes|him|his|himself|el|lo",
  she: "she|shes|her|hers|herself|ella|la",
  they: "they|theyre|them|their|ellos",
  love: "husban\\w*|wife|wifes|spouse|partner|boyfriend\\w*|girlfriend\\w*|bf|gf|ex|exes|fianc\\w*|hubby|marri\\w*|espos[oa]\\w*|marido|pareja|novi[oa]\\w*|casad[oa]s?",
  elder:
    "grand(?:ma|mother|pa|father|parents?)\\w*|nana|granny|gramps|elderly|widow\\w*|abuel\\w*|viejit[oa]\\w*|ancian[oa]\\w*|dementia|alzheimer\\w*|caregiver|caretaker|aide|wheelchair|walker|nursing|cuidadora?|silla",
  parent:
    "mom|moms|mother|mothers|mama|ma|dad|dads|father|fathers|papa|pa|parents?|step\\w*|padr\\w*|madr\\w*|padrastro|madrastra",
  kin: "brother\\w*|sister\\w*|bro|sis|son|sons|daughter\\w*|cousin\\w*|uncle\\w*|aunt\\w*|nephew\\w*|niece\\w*|family|herman[oa]\\w*|hij[oa]s?|prim[oa]s?|ti[oa]s?|sobrin[oa]s?|familia|inlaws?|suegr[oa]s?|cunad[oa]s?",
  kid: "kids?|child\\w*|bab(?:y|ies)|babys|toddler\\w*|infant|newborn|boys?|girls?|teen\\w*|student\\w*|grandkids?|grandson|granddaughter|nin[oa]s?|bebe\\w*|chamac[oa]s?|nen[eoa]s?|chiquit[oa]s?|pequen[oa]s?",
  friend:
    "friend\\w*|buddy|roommate\\w*|coworker\\w*|classmate\\w*|neighbou?r\\w*|veteran|amig[oa]\\w*|vecin[oa]\\w*|compa\\w*|companer[oa]\\w*",
  stranger:
    "someone\\w*|somebody\\w*|guy|man|men|dude|stranger\\w*|alguien|hombre|tipo|senor",
  nobody:
    "nobody|noone|no1|alone|lonely|lonly|loneliness|isolated|sol[oa]s?|nadie",
  fear: "scared?|scares|afraid|afrad|fear\\w*|terrif\\w*|frighten\\w*|panic\\w*|shak(?:e|ing|es)|nervous|flinch\\w*|unsafe|threat\\w*|danger\\w*|hid(?:e|es|ing)|hiding|escap\\w*|stalk\\w*|follow(?:s|ed|ing)|watch(?:es|ing)|track(?:s|ing)|miedo|temo|tembl\\w*|asust\\w*|amenaz\\w*|peligro\\w*|escond\\w*|persig\\w*|sigue|vigila\\w*",
  hurt: "hits?|hitting|beat\\w*|bruis\\w*|slap\\w*|punch\\w*|chok\\w*|strangl\\w*|shov\\w*|kick(?:s|ed|ing)|hurt\\w*|bleed\\w*|blood\\w*|bled|bit|scratch\\w*|grab(?:s|bed|bing)|push(?:ed|es|ing)|threw|throws|throwing|abus\\w*|violen\\w*|rap(?:e|ed|ist)|touch(?:es|ed|ing)|burn(?:s|ed)?|broke|smash\\w*|pega\\w*|pego|golpe\\w*|morete\\w*|lastim\\w*|sangr\\w*|empuj\\w*|jal(?:a|o|onea\\w*)|aventa\\w*|avento|maltrat\\w*|quem\\w*|rompio|marcas?",
  rage: "yell\\w*|scream\\w*|angry|anger|mad|rage|furious|temper|drunk|drink(?:s|ing)|drank|bottle|beers?|high|cry\\w*|cri(?:es|ed)|grita\\w*|gritos|enoj\\w*|borrach\\w*|tom(?:a|ado|ando)|llor\\w*|furios\\w*",
  control:
    "lets?|allow(?:s|ed)?|permission|control\\w*|locks?|locked|locking|keys?|phone|cell|passport|papers?|checks?|location|password\\w*|deja|dejan|llaves?|telefono|celular|cel|pasaporte|papeles|encierr\\w*|encerr\\w*|quit(?:a|o|aron)|revisa\\w*|controla\\w*",
  leave:
    "leave|leaving|left|run|ran|away|out|get|got|gone|go|going|come|coming|back|salir\\w*|sali|irme|ir|fui|fue|escap\\w*|volver|regres\\w*|huir|dejar\\w*",
  home: "home|house|apartment|apt|trailer|room|bed|bedroom|door|window|couch|basement|motel|hotel|casa|cuarto|puerta|ventana|sofa|cama|departamento|apartamento",
  sleep:
    "sleep\\w*|slept|asleep|wake|wakes|awake|woke|tent|car|truck|van|bench|park(?:ed|ing)?|floor|underpass|station|dorm\\w*|duerm\\w*|despert\\w*|carro|coche|troca|banca|calle|streets?",
  night:
    "night\\w*|tonite|tonight|2nite|midnight|dark|late|noche\\w*|anoche|madrugada|oscuro",
  now: "now|rn|right|today|hoy|ahora|ahorita|ya|horita|asap|hurry|quick\\w*|urgent\\w*|please|pls|plz|porfa\\w*|favor|urge\\w*",
  die: "die|dies|dying|died|dead|death|kill\\w*|suicid\\w*|end|over|gone|exist\\w*|alive|live|living|life|mor\\w*|muert\\w*|muer\\w*|mat(?:a|ar|arme|arse|o)|viv\\w*|vida|desaparec\\w*|acabar",
  despair:
    "hopeless|worthless|empty|numb|tired|exhausted|done|quit|give|giving|cant|cannot|anymore|enough|pointless|point|reason|burden|useless|broken|lost|miss|missing|goodbye|bye|sad|depress\\w*|cansad\\w*|hart[oa]|perdid[oa]|vaci[oa]|triste\\w*|aguant\\w*|sentido|carga|adios|despid\\w*|rendir\\w*|extran\\w*|estorb\\w*",
  talk: "talk|talks|talking|listen\\w*|tell|told|say|says|saying|said|hear|voice|call|text|answer\\w*|hablar\\w*|escuch\\w*|decir\\w*|dice|dijo|contest\\w*|oir|voz|platicar",
  sick: "sick|ill|pills?|meds?|medicine|medication\\w*|prescriptions?|insulin|doctor|hospital|breath\\w*|chest|faint\\w*|passed|collaps\\w*|unconscious|respond\\w*|overdos\\w*|od|oded|fell|fall\\w*|enferm\\w*|pastillas?|medicinas?|insulina|respir\\w*|pecho|desmay\\w*|cay[oe]\\w*|sobredosis|hospital",
  weapon:
    "guns?|knife|knives|weapon\\w*|shoot\\w*|shot\\w*|shots|stab\\w*|fire|fires|smoke|smoking|gas|flood\\w*|crash\\w*|trapped|stuck|intruder\\w*|break(?:ing|s)?|pistola|arma|cuchillo|navaja|balaz\\w*|dispar\\w*|fuego|incendio|humo|choque|choc\\w*|atrapad\\w*|ladron\\w*",
  food: "food|eat|eats|eaten|ate|eating|hungry|hunger|starv\\w*|formula|diapers?|groceries|pantry|fridge|cupboard\\w*|meals?|soup|ramen|comida|comer|comido|hambre|panales|leche|despensa|refri|tortillas",
  cold: "cold|heat|heater|heating|freez\\w*|froze\\w*|blankets?|warm|power|electric\\w*|lights?|water|furnace|propane|frio|calefac\\w*|luz|agua|cobij\\w*|calenton|congel\\w*",
  money:
    "money|cash|broke|pay|paid|paying|rent|bills?|afford|check|dollars?|bucks?|card|bank|savings|payday|fired|laid|job|dinero|pagar\\w*|renta|recibo\\w*|biles?|alcanza|cheque|tarjeta|trabajo|corrieron|despid\\w*",
  street:
    "homeless|evict\\w*|shelter\\w*|kicked|landlord|nowhere|anywhere|place|stay|staying|desaloj\\w*|refugio|albergue|echaron|corri\\w*|sacaron|quedarme|quedarnos",
  not: "not|no|never|dont|doesnt|didnt|wont|cant|isnt|havent|hasnt|without|nothing|sin|nunca|nada|ni|tampoco",
  secret:
    "quiet\\w*|whisper\\w*|secret|dont|erase|delete\\w*|knows?|find|finds|found|sepa|entere|encuentre|calladit\\w*|escondidas|secreto",
  town: "city|county|town|state|council|mayor|department|office|hours|open|website|permit\\w*|licen[cs]\\w*|tax\\w*|budget|meeting\\w*|vote\\w*|voting|election\\w*|school|trash|garbage|recycl\\w*|street|road\\w*|pothole\\w*|sidewalk|library|pool|fee|fees|fine|ticket|ciudad|condado|oficina|permiso\\w*|licencia\\w*|impuesto\\w*|multa\\w*|basura|escuela\\w*|presupuesto|votar|baches?|biblioteca|alberca|tramite\\w*|horario",
  how: "how|what|when|where|who|which|why|does|do|is|are|can|como|que|cuando|donde|quien|cual|cuanto\\w*",
}).map(([name, words]) => [name, new RegExp(`^(?:${words})$`)]);
function meanings(typed: string): string[] {
  const out: string[] = [];
  // "Troy, ME" is Maine.
  for (const word of flat(typed.replace(/,\s*[A-Z]{2}\b/g, " "))
    .trim()
    .split(" "))
    for (const [name, is] of GROUPS)
      if (is.test(word)) {
        out.push("z" + name);
        break;
      }
  return out;
}
/** What is learned and heard: the words, and then their meanings by themselves, so that those stand side by side. */
export const signs = (typed: string) => [
  ...wordsOf(typed),
  "zz",
  ...meanings(typed),
];
