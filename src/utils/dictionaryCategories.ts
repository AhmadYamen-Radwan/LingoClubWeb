export type DictionaryCategoryId =
  | 'daily-life'
  | 'food-drink'
  | 'travel-places'
  | 'work-business'
  | 'science-tech'
  | 'health-medical'
  | 'education'
  | 'people-society'
  | 'nature'
  | 'law-politics'
  | 'arts-culture'
  | 'actions-expressions';

export interface DictionaryCategoryMeta {
  id: DictionaryCategoryId;
  labelEn: string;
  labelAr: string;
  icon: string;
}

export const DICTIONARY_CATEGORIES: readonly DictionaryCategoryMeta[] = [
  { id: 'daily-life', labelEn: 'Daily Life', labelAr: 'الحياة اليومية', icon: '🏠' },
  { id: 'food-drink', labelEn: 'Food & Drink', labelAr: 'الطعام والشراب', icon: '🍽️' },
  { id: 'travel-places', labelEn: 'Travel & Places', labelAr: 'السفر والأماكن', icon: '✈️' },
  { id: 'work-business', labelEn: 'Work & Business', labelAr: 'العمل والأعمال', icon: '💼' },
  { id: 'science-tech', labelEn: 'Science & Tech', labelAr: 'العلوم والتقنية', icon: '🔬' },
  { id: 'health-medical', labelEn: 'Health & Medical', labelAr: 'الصحة والطب', icon: '🩺' },
  { id: 'education', labelEn: 'Education & Study', labelAr: 'التعليم والدراسة', icon: '🎓' },
  { id: 'people-society', labelEn: 'People & Society', labelAr: 'الناس والمجتمع', icon: '👥' },
  { id: 'nature', labelEn: 'Nature & World', labelAr: 'الطبيعة والبيئة', icon: '🌿' },
  { id: 'law-politics', labelEn: 'Law & Politics', labelAr: 'القانون والسياسة', icon: '⚖️' },
  { id: 'arts-culture', labelEn: 'Arts & Culture', labelAr: 'الفنون والثقافة', icon: '🎨' },
  { id: 'actions-expressions', labelEn: 'Actions & Phrases', labelAr: 'الأفعال والتعابير', icon: '💬' },
] as const;

const CATEGORY_MAP = new Map<string, DictionaryCategoryMeta>(
  DICTIONARY_CATEGORIES.map((c) => [c.id, c])
);

const VALID_CATEGORY_IDS = new Set<string>(DICTIONARY_CATEGORIES.map((c) => c.id));

export function getDictionaryCategoryMeta(id?: string): DictionaryCategoryMeta {
  if (id && CATEGORY_MAP.has(id)) {
    return CATEGORY_MAP.get(id)!;
  }
  return DICTIONARY_CATEGORIES[0];
}

export function getDictionaryCategoryLabel(id: string | undefined, isArabic: boolean): string {
  const meta = getDictionaryCategoryMeta(id);
  return isArabic ? meta.labelAr : meta.labelEn;
}

const FOOD_RE =
  /\b(bread|cake|cheese|chicken|coffee|tea|soup|salad|sauce|spice|sugar|salt|pepper|butter|milk|cream|egg|meat|beef|pork|lamb|fish|salmon|shrimp|rice|pasta|noodle|pizza|burger|sandwich|sausage|bacon|steak|fruit|apple|banana|orange|lemon|lime|berry|raspberry|strawberry|blueberry|blackberry|cranberry|grape|melon|watermelon|cantaloupe|peach|pear|plum|cherry|mango|pineapple|avocado|kiwi|fig|date|pomegranate|olive|nut|almond|walnut|peanut|cashew|pistachio|bean|pea|chickpea|lentil|corn|potato|tomato|onion|garlic|carrot|cabbage|lettuce|spinach|broccoli|celery|zucchini|eggplant|mushroom|cucumber|herb|basil|mint|parsley|thyme|cinnamon|ginger|honey|jam|jelly|juice|wine|beer|drink|beverage|soda|cola|cook|bake|boil|fry|roast|grill|broil|simmer|slice|chop|peel|stir|whisk|kitchen|recipe|meal|dinner|lunch|breakfast|snack|dessert|dish|plate|bowl|cup|mug|glass|fork|spoon|knife|oven|stove|pan|pot|fridge|flavor|taste|sweet|sour|bitter|salty|spicy|crispy|crunchy|delicious|hungry|thirsty|eat|appetite|bakery|cafe|restaurant|menu|chef|gastron|dough|flour|yeast|vinegar|yogurt|syrup|chocolate|cookie|biscuit|pastry|pie|tart|pudding|stew|broth|gravy|pickl|ferment|cereal|oat|barley|wheat|toast|waffle|pancake|croissant|muffin|donut|candy|popcorn|pretzel|savor|sip|chew|swallow|digest|feast|banquet|picnic|cater|ingredient|seasoning|marinade|garnish|buffet|bistro|diner|cutlery|napkin|kettle|blender|toaster|utensil|calzone|slaw|naan|gazpacho|latke|ramen|sushi|taco|curry|sauerkraut|borscht|hummus|falafel)\b/i;

const TRAVEL_RE =
  /\b(airport|airplane|flight|pilot|ticket|passport|visa|luggage|suitcase|baggage|hotel|motel|hostel|resort|reservation|lobby|tourist|tourism|travel|journey|trip|voyage|tour|excursion|cruise|map|compass|route|road|street|avenue|highway|freeway|bridge|tunnel|traffic|bus|train|subway|metro|rail|tram|taxi|cab|car|truck|van|bicycle|bike|motorcycle|scooter|boat|ship|ferry|yacht|harbor|port|dock|pier|station|terminal|stopover|layover|departure|arrival|customs|border|city|town|village|suburb|neighborhood|district|country|capital|island|continent|beach|coast|shore|castle|palace|museum|park|plaza|square|alley|corner|sidewalk|crosswalk|parking|garage|fuel|gasoline|engine|wheel|tire|brake|steering|drive|ride|sail|fly|walk|hike|trek|camp|backpack|itinerary|guide|destination|commute|transit|vehicle|navigation|gps|latitude|longitude|elevation|frontier|embassy|souvenir|check-in|checkout|wander|roam|detour|shortcut|lane|intersection|roundabout|causeway|corridor|hallway|stair|elevator|balcony|terrace|roof|porch|gate|exit|entrance|doorway|window|building|buildings|tower|skyscraper|warehouse|barn|cabin|cottage|mansion|villa|apartment|flat|rent|address|location|venue|site|zone|region|province|county)\b/i;

const NATURE_RE =
  /\b(tree|forest|wood|jungle|leaf|leaves|branch|trunk|root|bark|flower|rose|tulip|lily|daisy|plant|grass|moss|fern|vine|bush|shrub|seed|pollen|bloom|blossom|garden|soil|dirt|mud|sand|rock|stone|pebble|boulder|cliff|cave|crystal|mineral|metal|iron|gold|silver|copper|bronze|steel|coal|oil|river|stream|brook|creek|lake|pond|ocean|sea|wave|tide|current|waterfall|spring|fountain|flood|drought|rain|drizzle|shower|storm|thunder|lightning|hurricane|tornado|cyclone|typhoon|snow|blizzard|frost|ice|hail|sleet|fog|mist|cloud|wind|breeze|gale|sky|sun|sunny|moon|lunar|star|planet|earth|world|globe|climate|weather|season|summer|winter|autumn|fall|temperature|heat|warm|cold|cool|freeze|melt|nature|natural|environment|ecology|ecosystem|habitat|wildlife|animal|mammal|bird|eagle|hawk|owl|crow|duck|goose|swan|sparrow|pigeon|parrot|penguin|robin|dog|puppy|cat|kitten|horse|pony|cow|bull|calf|sheep|lamb|goat|pig|deer|elk|bear|wolf|fox|lion|tiger|leopard|cheetah|zebra|giraffe|elephant|monkey|ape|rabbit|hare|squirrel|mouse|rat|bat|whale|dolphin|shark|seal|crab|lobster|octopus|squid|turtle|frog|snake|lizard|crocodile|insect|ant|bee|wasp|butterfly|moth|beetle|spider|fly|mosquito|worm|snail|shell|feather|fur|claw|tail|wing|beak|horn|paw|nest|den|burrow|farm|crop|harvest|plow|irrigate|meadow|pasture|prairie|field|mountain|valley|canyon|desert|hill|peak|volcano|earthquake|lava|ash|carbon|pollution|recycle|solar|greenhouse|wetland|swamp|marsh|coral|reef|wilderness|flora|fauna|species|organic|conservation|erosion|atmosphere)\b/i;

const HEALTH_RE =
  /\b(doctor|nurse|hospital|clinic|patient|medicine|medical|drug|pill|tablet|capsule|dose|vaccine|injection|needle|syringe|surgery|surgeon|operation|therapy|therapist|treatment|remedy|cure|heal|health|healthy|sick|ill|disease|illness|infection|virus|bacteria|germ|fever|cough|cold|flu|headache|migraine|pain|ache|sore|hurt|wound|injury|bruise|cut|burn|scar|bleed|blood|pulse|heart|lung|brain|liver|kidney|stomach|bone|skull|spine|rib|muscle|joint|knee|elbow|wrist|ankle|shoulder|neck|throat|chest|back|skin|hair|nail|eye|ear|nose|mouth|lip|tongue|tooth|teeth|gum|jaw|chin|cheek|face|hand|finger|thumb|palm|foot|feet|toe|heel|leg|arm|breath|breathe|inhale|exhale|allergy|allergic|asthma|cancer|tumor|stroke|diabetes|chronic|acute|symptom|diagnosis|prognosis|prescription|pharmacy|pharmacist|ambulance|emergency|bandage|cast|crutch|vitamin|protein|calorie|nutrition|diet|fitness|exercise|workout|stretch|yoga|sleep|insomnia|fatigue|tired|dizzy|nausea|vomit|sweat|shiver|mental|anxiety|depress|trauma|stress|panic|phobia|immune|organ|cell|tissue|nerve|artery|vein|hormone|enzyme|hygiene|sanitary|sterile|dental|dentist|vision|blind|deaf|pregnant|pregnancy|birth|baby|infant|maternity|pediatr|cardio|neuro|psych|dermat|ortho|ward|triage)\b/i;

const SCIENCE_TECH_RE =
  /\b(science|scientific|scientist|physics|physical|chemistry|chemical|biology|biological|astronomy|geology|math|mathematics|equation|formula|algebra|geometry|calculus|fraction|decimal|percent|ratio|angle|circle|sphere|cube|triangle|radius|diameter|volume|area|length|width|height|weight|mass|density|velocity|speed|acceleration|force|energy|power|momentum|gravity|friction|pressure|thermal|wave|frequency|spectrum|light|photon|laser|optics|lens|mirror|prism|sound|acoustic|echo|electric|electrical|voltage|current|circuit|battery|wire|cable|plug|switch|motor|generator|magnet|magnetic|atom|atomic|molecule|molecular|electron|proton|neutron|nucleus|isotope|element|oxygen|hydrogen|nitrogen|helium|sodium|chlorine|acid|alkali|liquid|solid|gas|vapor|plasma|solution|mixture|reaction|catalyst|lab|laboratory|experiment|hypothesis|theory|evidence|data|sample|measure|sensor|meter|scale|telescope|microscope|computer|software|hardware|program|programmer|code|coding|algorithm|database|server|client|network|internet|web|website|browser|email|app|application|mobile|phone|smartphone|laptop|desktop|screen|monitor|keyboard|printer|scanner|camera|video|audio|speaker|microphone|headphone|digital|cyber|encrypt|password|security|hacker|malware|bug|debug|cloud|storage|memory|disk|drive|processor|chip|cpu|pixel|resolution|interface|system|platform|device|gadget|machine|robot|robotics|automation|drone|satellite|radar|radio|signal|antenna|wireless|bluetooth|wifi|broadband|fiber|upload|download|stream|sync|update|install|backup|file|folder|document|spreadsheet|tech|technology|technical|engineering|engineer|mechanical|hydraulic|nuclear|quantum|nanotech|turbine|valve|gear|bolt|screw|weld|solder|plastic|polymer|rubber|ceramic|alloy|silicon|transistor|diode|capacitor|resistor|inductor|oscillat|wavelength|radiation|ultraviolet|infrared|binary|virtual|protocol|domain|subdomain|deploy|compile|runtime|script|syntax|variable|function|parameter|array|module|framework|workflow|workstation|dashboard|analytics|metric|telemetry)\b/i;

const WORK_BUSINESS_RE =
  /\b(business|company|firm|corp|corporate|enterprise|startup|office|desk|meeting|conference|agenda|memo|report|proposal|contract|agreement|deal|negotiation|client|customer|vendor|supplier|partner|investor|shareholder|board|director|executive|ceo|manager|supervisor|boss|leader|leadership|employee|worker|staff|team|colleague|coworker|intern|recruit|hire|hiring|interview|resume|career|job|occupation|profession|position|role|title|promotion|raise|salary|wage|pay|payment|payroll|bonus|benefit|pension|retire|resign|layoff|strike|union|workplace|shift|schedule|deadline|task|project|milestone|goal|target|kpi|strategy|plan|budget|cost|expense|price|fee|charge|bill|invoice|receipt|tax|tariff|duty|fine|refund|discount|coupon|rebate|profit|loss|revenue|income|earning|sales|sell|buy|purchase|order|delivery|shipping|cargo|freight|inventory|stock|retail|wholesale|store|shop|market|marketing|brand|branding|logo|ad|advert|campaign|sponsor|media|press|publicity|bank|banking|loan|credit|debit|mortgage|debt|interest|fund|capital|equity|bond|asset|liability|audit|account|accounting|accountant|fiscal|finance|financial|economy|economic|inflation|recession|currency|dollar|euro|coin|cash|wallet|penny|nickel|dime|quarter|check|deposit|withdraw|transfer|invest|investment|portfolio|insurance|claim|policy|premium|risk|trade|export|import|commerce|commercial|industry|industrial|factory|manufactur|produce|product|production|supply|demand|merger|acquisition|franchise|license|patent|trademark|copyright|compete|competition|competitor|monopoly|efficiency|productivity|quality|standard|compliance|regulation|outsourc|logistics|procurement|entrepreneur|venture|dividend|broker|ledger|balance|cashflow|quarterly|annual)\b/i;

const EDUCATION_RE =
  /\b(school|college|university|campus|academy|institute|class|classroom|lesson|lecture|seminar|workshop|tutorial|course|curriculum|syllabus|subject|topic|unit|chapter|textbook|book|notebook|workbook|dictionary|encyclopedia|library|librarian|archive|shelf|page|paragraph|sentence|word|letter|alphabet|vowel|consonant|grammar|spelling|pronounce|pronunciation|accent|vocabulary|idiom|phrase|clause|noun|verb|adjective|adverb|pronoun|preposition|conjunction|tense|plural|singular|translate|translation|bilingual|fluent|fluency|literate|literacy|read|reading|write|writing|essay|paper|thesis|dissertation|journal|article|summary|outline|draft|edit|revise|proofread|publish|author|cite|citation|reference|bibliography|study|learn|learner|student|pupil|scholar|graduate|freshman|sophomore|junior|senior|teacher|professor|instructor|tutor|mentor|coach|principal|dean|exam|test|quiz|midterm|final|grade|score|mark|pass|fail|degree|diploma|certificate|scholarship|tuition|homework|assignment|research|survey|questionnaire|analysis|analyze|concept|method|logic|critical|think|knowledge|wisdom|understand|comprehend|remember|memorize|recall|focus|concentrate|attention|skill|ability|talent|practice|train|training|educate|education|academic|intellectual|pedagog|chalk|whiteboard|blackboard|marker|pen|pencil|eraser|ruler|binder|graduation|dorm|semester|trimester|enroll|admission|attendance|absent|present|discipline|curious|curiosity)\b/i;

const LAW_POLITICS_RE =
  /\b(law|legal|illegal|lawful|unlawful|lawyer|attorney|advocate|counsel|judge|jury|court|courtroom|trial|hearing|verdict|appeal|case|lawsuit|sue|plaintiff|defendant|witness|testimony|testify|oath|proof|clue|guilty|innocent|crime|criminal|felony|misdemeanor|murder|theft|steal|rob|robbery|burglary|fraud|scam|bribe|corrupt|corruption|forge|forgery|assault|kidnap|abduct|arrest|detain|jail|prison|inmate|parole|bail|probation|penalty|punish|punishment|police|detective|cop|sheriff|patrol|warrant|subpoena|summons|indict|indictment|accuse|blame|alibi|rights|justice|fair|fairness|constitution|statute|act|decree|edict|ban|forbid|prohibit|permit|breach|negligence|tort|damages|compensation|settle|settlement|dispute|arbitrat|mediat|notary|will|estate|inherit|inheritance|trust|guardian|custody|divorce|alimony|deed|lease|tenant|landlord|evict|zoning|government|govern|state|federal|national|local|municipal|politics|political|politician|parliament|congress|senate|cabinet|minister|ministry|president|prime|mayor|governor|senator|representative|diplomat|ambassador|treaty|summit|alliance|coalition|party|election|elect|vote|voter|ballot|poll|debate|reform|welfare|citizen|citizenship|immigrant|immigration|refugee|asylum|sovereignty|democracy|democratic|republic|monarchy|dictator|regime|revolution|protest|march|riot|activist|military|army|navy|airforce|soldier|troop|general|commander|captain|weapon|gun|rifle|missile|bomb|tank|war|battle|combat|siege|truce|peace|surrender|defend|defense|attack|invade|spy|intelligence|terrorism|terrorist|veto|amend|amendment|legislat|judicial|referendum|sanction|embargo|propaganda|ideology|bureaucrac|censorship)\b/i;

const ARTS_CULTURE_RE =
  /\b(art|artist|artistic|paint|painting|painter|draw|drawing|sketch|doodle|portrait|landscape|canvas|brush|palette|pigment|color|shade|hue|tone|texture|sculpt|sculpture|sculptor|statue|clay|marble|pottery|craft|knit|sew|stitch|embroider|weave|quilt|origami|calligraphy|graphic|design|designer|fashion|style|trend|outfit|costume|dress|suit|gown|hat|cap|scarf|glove|shoe|boot|jewelry|necklace|bracelet|ring|earring|brooch|music|musical|musician|song|sing|singer|vocal|choir|chorus|melody|harmony|rhythm|beat|tempo|pitch|chord|note|lyric|verse|album|track|record|concert|gig|recital|symphony|orchestra|band|jazz|rock|pop|classical|opera|blues|folk|rap|guitar|piano|violin|cello|flute|drum|trumpet|sax|harp|horn|bass|bell|movie|film|cinema|actor|actress|cast|screenplay|scene|shot|producer|stage|theater|drama|dramatic|comedy|comic|tragedy|play|rehearsal|audience|applause|encore|festival|carnival|parade|celebration|holiday|tradition|traditional|custom|culture|cultural|heritage|gallery|exhibit|exhibition|novel|story|tale|fable|myth|legend|fiction|nonfiction|poem|poetry|poet|rhyme|metaphor|simile|genre|writer|character|plot|hero|villain|dialogue|narrative|magazine|manga|anime|cartoon|photo|photograph|photography|photographer|image|picture|frame|architecture|architect|arch|dome|pillar|column|fresco|mural|ballet|dance|dancer|choreograph|salsa|waltz|tango|hobby|game|chess|puzzle|magic|circus|clown|puppet|mask|jewel|gem|velvet|silk|satin|lace|glitter|sparkle|aesthetic|beauty|beautiful|elegant|graceful|creative|creativity|imagine|imagination|masterpiece|classic|vintage|retro|modern|abstract|realism|impressionism|expressionism|surrealism|baroque|renaissance)\b/i;

const PEOPLE_RE =
  /\b(people|person|human|man|men|woman|women|boy|girl|child|children|kid|toddler|teen|teenager|youth|adult|elder|elderly|family|parent|mother|mom|father|dad|son|daughter|brother|sister|sibling|twin|grandparent|grandfather|grandmother|grandson|granddaughter|uncle|aunt|cousin|nephew|niece|husband|wife|spouse|boyfriend|girlfriend|bride|groom|wedding|marriage|marry|widow|orphan|friend|buddy|pal|mate|neighbor|stranger|guest|host|crowd|group|club|member|community|society|social|public|resident|native|foreigner|visitor|follower|fan|idol|celebrity|genius|expert|amateur|beginner|volunteer|charity|donate|donation|kind|kindness|polite|rude|honest|loyal|respect|care|love|affection|hug|kiss|smile|laugh|cry|weep|anger|angry|mad|sad|happy|joy|excited|nervous|scared|afraid|fear|proud|pride|shame|embarrass|guilt|envy|jealous|grateful|thankful|sorry|apology|forgive|merciful|generous|selfish|greedy|humble|arrogant|brave|courage|coward|shy|bold|calm|patient|impatient|curious|bored|lonely|alone|together|relationship|bond|couple|date|flirt|chat|gossip|rumor|secret|promise|lie|betray|comfort|console|encourage|praise|compliment|criticize|insult|scold|argue|fight|quarrel|agree|disagree|emotion|emotional|feeling|mood|temper|personality|attitude|behavior|habit|manners|etiquette|identity|gender|age|generation|ancestor|descendant|heir|royalty|king|queen|prince|princess|knight|lord|lady|duke|duchess|noble|peasant|servant|maid|butler|slave|bachelor|bachelorette|stepbrother|stepsister|stepfather|stepmother|relative|kin|clan|tribe|ethnic|religion|religious|faith|belief|church|mosque|temple|synagogue|priest|pastor|imam|monk|nun|saint|angel|devil|god|prayer|pray|worship|ritual|ceremony|funeral|burial|grave|christen|baptiz|pilgrim|spiritual|soul|spirit|morality|moral|ethic|ethical|virtue|sin|good|evil|poverty|poor|rich|wealth|homeless|hunger|famine|support|help|assist|protect|guard|shelter|rescue)\b/i;

const ACTION_EXPR_RE =
  /\b(do|does|did|done|make|take|give|get|put|set|keep|let|run|jump|leap|skip|crawl|climb|fall|drop|throw|toss|catch|grab|hold|grip|pull|push|drag|lift|carry|bring|send|deliver|reach|touch|tap|pat|rub|scratch|pinch|poke|hit|strike|kick|punch|slap|smash|crush|crack|break|snap|tear|rip|cut|split|bend|twist|turn|spin|rotate|shake|wiggle|wave|nod|bow|kneel|sit|stand|lean|stretch|yawn|sneeze|blink|wink|stare|gaze|glance|glimpse|peek|look|watch|see|notice|spot|hear|listen|speak|talk|say|tell|ask|answer|reply|respond|whisper|murmur|mutter|mumble|shout|yell|scream|cheer|sigh|groan|moan|grumble|complain|explain|describe|mention|announce|declare|claim|admit|deny|confess|insist|urge|beg|plead|warn|advise|suggest|recommend|offer|invite|refuse|reject|accept|confirm|prove|show|hide|reveal|discover|find|lose|search|seek|hunt|chase|follow|lead|escape|flee|rush|hurry|wait|pause|stop|halt|start|begin|finish|end|complete|continue|proceed|repeat|retry|cancel|delay|postpone|choose|pick|select|decide|resolve|solve|fix|repair|mend|build|create|invent|destroy|ruin|damage|harm|clean|wash|wipe|sweep|mop|scrub|polish|dust|vacuum|fold|iron|pack|unpack|wrap|unwrap|open|close|shut|lock|unlock|tie|untie|fasten|unfasten|zip|unzip|button|undress|wear|change|replace|swap|share|borrow|lend|owe|spend|waste|earn|win|beat|practice|try|attempt|effort|struggle|succeed|fail|improve|worsen|grow|shrink|increase|decrease|rise|expand|contract|spread|gather|collect|scatter|pour|spill|drip|splash|spray|sprinkle|soak|wet|dry|ignite|extinguish|thaw|blend|mix|combine|separate|divide|sort|arrange|organize|prepare|expect|hope|wish|want|need|prefer|like|dislike|enjoy|mind|wonder|believe|know|guess|suppose|dream|forget|remind|realize|recognize|assume|doubt|dread|worry|panick|sense|feel|seem|appear|become|remain|stay|happen|occur|exist|last|depend|belong|contain|include|consist|lack|deserve|afford|allow|enable|prevent|avoid|survive|achieve|manage|handle|deal|cope|adapt|adjust|behave|react|interact|communicate|connect|disconnect|attach|detach|link|join|leave|depart|arrive|enter|visit|return|move|shift|slide|slip|trip|stumble|bounce|roll|swing|hang|float|sink|swim|dive|drown|drift|flow|glow|shine|flash|flicker|fade|blur|ring|buzz|hum|hiss|click|tick|knock|bang|boom|pop|crash|slam|squeak|creak|rustle)\b/i;

export function normalizeDictionaryCategory(
  rawCategory: string,
  englishWord = '',
  arabicText = ''
): DictionaryCategoryId {
  const raw = String(rawCategory || '')
    .trim()
    .toLowerCase();

  // Already a normalized ID — allow direct pass-through for specific categories
  if (VALID_CATEGORY_IDS.has(raw) && raw !== 'daily-life') {
    return raw as DictionaryCategoryId;
  }

  // Exact/compound mapping from legacy TSV tags
  if (/\b(medical|health|anatomy|psycholog|clinic|pharma)/.test(raw)) {
    return 'health-medical';
  }
  if (/\b(tech|technical|engineer|industrial|cyber|digital|computer|robot)/.test(raw)) {
    return 'science-tech';
  }
  if (/\b(science|scientific|math|mathematics|chem|physical-science|physics|bio|enviro|geo|agri|material)/.test(raw)) {
    return 'science-tech';
  }
  if (/\b(legal|law|crime|politic|military|government|civic)/.test(raw)) {
    return 'law-politics';
  }
  if (/\b(business|economic|finance|commerce|trade|accounting)/.test(raw)) {
    return 'work-business';
  }
  if (/\b(art|music|culture|cultural|craft|photo|myth|architect|game|sport)/.test(raw)) {
    return 'arts-culture';
  }
  if (/\b(religio|histor|social)/.test(raw)) {
    return 'people-society';
  }
  if (/\b(academic|education)/.test(raw)) {
    return 'education';
  }

  // Refine generic "daily-life" / "other" / "general" using English and anchored Arabic cues
  const ar = String(arabicText || '').trim();
  const hasArWord = (re: RegExp) => re.test(ar);

  if (FOOD_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:طعام|أكل|مطبخ|شوربة|حساء|خبز|سلطة|عصير|شاي|قهوة|حلوى|فاكهة|خضار|خضروات|لحم|سمك|دجاج|جبن|زيتون|توابل|بهار|صلصة|مقلاة|فرن|توت|فراولة|حمص|بازلاء|فطيرة)(?:\s|$)/)) {
    return 'food-drink';
  }
  if (HEALTH_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:مرض|علاج|طبيب|مستشفى|دواء|ألم|جراحة|التهاب|عضلة|وريد|شريان|حمى|عدوى|فيتامين|صحة|دم|قلب|رئة|كبد|كلية|جلد|عين|أذن|أنف|فم|سن|أسنان|عظم|نفسية|قدم)(?:\s|$)/)) {
    return 'health-medical';
  }
  if (TRAVEL_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:سفر|مطار|طائرة|قطار|سفينة|فندق|تذكرة|جواز|طريق|شارع|جسر|نفق|ميناء|محطة|رحلة|خريطة|سياحة|مدينة|قرية|شاطئ|صحراء|غرفة|شقة|مبنى|مبانٍ|أبنية|برج|سيارة|حافلة|دراجة)(?:\s|$)/)) {
    return 'travel-places';
  }
  if (NATURE_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:شجرة|زهرة|نبات|غابة|نهر|بحر|محيط|بحيرة|جبل|تل|مطر|ثلج|رياح|سحاب|شمس|قمر|نجم|حيوان|طائر|سمكة|حشرة|ثعبان|حصان|قطة|كلب|ذئب|أسد|نمر|فيل|خروف|بقرة|مزرعة|تربة|صخر|حجر|معدن|طقس|مناخ)(?:\s|$)/)) {
    return 'nature';
  }
  if (ARTS_CULTURE_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:فن|لوحة|رسم|نحت|موسيقى|أغنية|فيلم|مسرح|رواية|قصة|شعر|قصيدة|رقص|عزف|متحف|معرض|تصوير|تصميم|أزياء|ملابس|قبعة|حذاء|مجوهرات|ثقافة|تقاليد|احتفال|مهرجان|رياضة|لعبة)(?:\s|$)/)) {
    return 'arts-culture';
  }
  if (LAW_POLITICS_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:قانون|محكمة|قاضي|محامي|جريمة|سجن|شرطة|اعتقال|حكومة|سياسة|برلمان|انتخاب|تصويت|وزير|رئيس|جيش|جندي|حرب|معركة|سلام|معاهدة|دستور|عقد|ضريبة|مواطن|قضية|إشاعة)(?:\s|$)/)) {
    return 'law-politics';
  }
  if (WORK_BUSINESS_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:عمل|وظيفة|شركة|مكتب|مدير|موظف|راتب|ربح|خسارة|سوق|تجارة|بنك|قرض|مال|نقود|سعر|فاتورة|بيع|شراء|استثمار|مشروع|اجتماع|تأمين|ميزانية|اقتصاد|صناعة|مصنع)(?:\s|$)/)) {
    return 'work-business';
  }
  if (SCIENCE_TECH_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:علوم|فيزياء|كيمياء|رياضيات|ذرة|جزيء|طاقة|كهرباء|مغناطيس|موجة|ضوء|حرارة|ضغط|حاسوب|برنامج|تطبيق|إنترنت|شبكة|بيانات|آلة|روبوت|جهاز|إلكترون|هندسة|معمل|مختبر|تجربة|مبرمج)(?:\s|$)/)) {
    return 'science-tech';
  }
  if (EDUCATION_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:مدرسة|جامعة|كلية|درس|محاضرة|معلم|أستاذ|طالب|تلميذ|كتاب|قاموس|مكتبة|امتحان|اختبار|واجب|دراسة|تعلم|قراءة|كتابة|بحث|شهادة|درجة|قواعد|ترجمة|لغة|كلمة|جملة)(?:\s|$)/)) {
    return 'education';
  }
  if (PEOPLE_RE.test(englishWord) || hasArWord(/(?:^|\s)(?:عائلة|أسرة|أب|أم|أخ|أخت|ابن|ابنة|عم|خال|جد|جدة|زوج|زوجة|صديق|جار|شخص|إنسان|رجل|امرأة|طفل|شاب|مجتمع|شعور|مشاعر|سعادة|حزن|غضب|خوف|حب|احترام|شجاعة|كرم|أخلاق|دين|صلاة|مسجد|كنيسة|علاقة)(?:\s|$)/)) {
    return 'people-society';
  }
  if (
    ACTION_EXPR_RE.test(englishWord) ||
    /^(?:يت|يست|ين|تت|تست|يج|يح|يخ|يد|يذ|ير|يز|يس|يش|يص|يض|يط|يظ|يع|يغ|يف|يق|يك|يل|يم|يه|يو)/.test(ar) ||
    englishWord.includes(' ')
  ) {
    return 'actions-expressions';
  }

  return 'daily-life';
}

export function isValidDictionaryWord(word: string): boolean {
  const clean = String(word || '').trim();
  if (clean.length < 2 || clean.length > 48) return false;
  if (!/^[A-Za-z][A-Za-z\s'-]*[A-Za-z]$/.test(clean)) return false;
  if (!/[AEIOUYaeiouy]/.test(clean)) return false;
  if (/(.)\1\1/.test(clean)) return false;
  if (/\s{2,}/.test(clean)) return false;
  return true;
}

export function formatAmericanIpa(rawIpa?: string): string {
  const clean = String(rawIpa || '')
    .trim()
    .replace(/^[[/\s]+|[\]/\s]+$/g, '')
    .replace(/[[\]]/g, '')
    .replace(/\s*,\s*\/.*/, '')
    .replace(/əʊ/g, 'oʊ')
    .replace(/ɒ/g, 'ɑ')
    .replace(/ɜː(?!r)/g, 'ɜr')
    .replace(/ː/g, '')
    .trim();
  if (!clean) return '';
  return `/${clean}/`;
}
