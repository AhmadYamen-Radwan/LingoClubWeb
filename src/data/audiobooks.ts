import { AudiobookItem } from '../types';

export const CURATED_AUDIOBOOKS: AudiobookItem[] = [
  {
    id: 'ab_a1_cafe',
    title: 'The Sunny Café Morning',
    subtitle: 'A gentle starter story about friendship, coffee, and a lost key.',
    narrator: 'Maya & Sam',
    cefrLevel: 'A1',
    genre: 'Everyday Story',
    chapters: [
      {
        id: 'ab_a1_c1',
        chapterNumber: 1,
        title: 'Table by the Window',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_c1_p1',
            english:
              'Every Friday morning, Sara walks to a small café near her house. The street is quiet, and the warm sun shines through the big glass window.',
            arabic:
              'كل صباح جمعة، تمشي سارة إلى مقهى صغير بالقرب من منزلها. الشارع هادئ، والشمس الدافئة تشرق عبر النافذة الزجاجية الكبيرة.',
            keyVocabulary: ['quiet', 'warm sun', 'near'],
          },
          {
            id: 'ab_a1_c1_p2',
            english:
              'She orders one mint tea and a fresh cheese sandwich. Today, a friendly neighbor named Omar sits at the next table with a bright red notebook.',
            arabic:
              'تطلب شاياً بالنعناع وشطيرة جبن طازجة. اليوم، يجلس جار ودود اسمه عمر على الطاولة المجاورة ومعه دفتر ملاحظات أحمر لامع.',
            keyVocabulary: ['orders', 'neighbor', 'notebook'],
          },
          {
            id: 'ab_a1_c1_p3',
            english:
              "'Excuse me,' Omar says with a smile. 'Do you have a spare pen? I want to write five new English words before work.'",
            arabic:
              'يقول عمر بابتسامة: «عفواً، هل لديكِ قلم إضافي؟ أريد أن أكتب خمس كلمات إنجليزية جديدة قبل العمل».',
            keyVocabulary: ['spare pen', 'before work'],
          },
        ],
        reflectionPrompt:
          'Ask a friend: What do you usually order at a café, and how do you politely ask to borrow a pen?',
      },
      {
        id: 'ab_a1_c2',
        chapterNumber: 2,
        title: 'The Green Keychain',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_c2_p1',
            english:
              'Ten minutes later, Omar stands up to leave, but he forgets his house keys next to the sugar bowl. Sara notices the green keychain right away.',
            arabic:
              'بعد عشر دقائق، يقف عمر للمغادرة، لكنه ينسى مفاتيح منزله بجانب وعاء السكر. تلاحظ سارة سلسلة المفاتيح الخضراء فوراً.',
            keyVocabulary: ['forgets', 'right away'],
          },
          {
            id: 'ab_a1_c2_p2',
            english:
              "She runs to the door and calls his name. Omar laughs and says, 'Thank you so much! Next Friday, your tea is on me!'",
            arabic:
              'تركض نحو الباب وتنادي اسمه. يضحك عمر ويقول: «شكراً جزيلاً لكِ! الجمعة القادمة، الشاي على حسابي!».',
            keyVocabulary: ['calls his name', 'on me'],
          },
        ],
        reflectionPrompt:
          'Roleplay the ending with a friend—one plays Sara returning the keys, and one plays Omar!',
      },
      {
        id: 'ab_a1_c3',
        chapterNumber: 3,
        title: 'The Friday English Club',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_c3_p1',
            english:
              'The next Friday, Omar arrives early with two cups of mint tea and a list of fun questions. Soon, two more neighbors join their table by the sunny window.',
            arabic:
              'في الجمعة التالية، يصل عمر مبكراً ومعه كوبان من الشاي بالنعناع وقائمة من الأسئلة الممتعة. وسرعان ما ينضم جاران آخران إلى طاولتهما بجانب النافذة المشمسة.',
            keyVocabulary: ['arrives early', 'join', 'sunny'],
          },
          {
            id: 'ab_a1_c3_p2',
            english:
              'They agree on one simple rule: during breakfast, everyone speaks only English for twenty minutes. Mistakes make them laugh, and every morning gets easier.',
            arabic:
              'يتفقون على قاعدة بسيطة: أثناء الإفطار، يتحدث الجميع بالإنجليزية فقط لمدة عشرين دقيقة. الأخطاء تضحكهم، ويصبح كل صباح أسهل.',
            keyVocabulary: ['simple rule', 'mistakes', 'easier'],
          },
        ],
        reflectionPrompt:
          'What 3 simple rules would make a weekly café English table fun for your friends?',
      },
    ],
  },
  {
    id: 'ab_a1_garden',
    title: 'The Rooftop Lemon Tree',
    subtitle: 'Neighbors team up to turn an empty apartment roof into a tiny green oasis.',
    narrator: 'Karim & Huda',
    cefrLevel: 'A1',
    genre: 'Neighborhood Tale',
    chapters: [
      {
        id: 'ab_a1_g_c1',
        chapterNumber: 1,
        title: 'Three Pots and a Dream',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_g_c1_p1',
            english:
              'Huda lives on the top floor of an old stone building. Every evening, she carries a small watering can up the stairs to check her three mint pots.',
            arabic:
              'تعيش هدى في الطابق العلوي من مبنى حجري قديم. كل مساء، تصعد الدرج حاملة إبريق سقي صغير لتتفقد أصص النعناع الثلاثة.',
            keyVocabulary: ['top floor', 'watering can', 'stairs'],
          },
          {
            id: 'ab_a1_g_c1_p2',
            english:
              'One Tuesday, Mr. Karim brings a young lemon tree in a blue clay pot. He asks, "May I place it in the sunny corner next to your mint?"',
            arabic:
              'في أحد أيام الثلاثاء، يحضر السيد كريم شجرة ليمون صغيرة في أصيص فخاري أزرق ويسأل: «هل يمكنني وضعها في الزاوية المشمسة بجانب نعناعك؟».',
            keyVocabulary: ['clay pot', 'corner', 'sunny'],
          },
        ],
        reflectionPrompt:
          'Describe a plant, tree, or balcony corner you enjoy using simple A1 adjectives.',
      },
      {
        id: 'ab_a1_g_c2',
        chapterNumber: 2,
        title: 'Windy Thursday',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_g_c2_p1',
            english:
              'On Thursday afternoon, a strong desert wind blows across the city. Huda hears a loud knock on the roof door and hurries upstairs with warm towels and rope.',
            arabic:
              'بعد ظهر الخميس، تهب رياح صحراوية قوية عبر المدينة. تسمع هدى صوت طرق قوي على باب السطح فتسرع إلى الأعلى ومعها مناشف دافئة وحبل.',
            keyVocabulary: ['strong wind', 'hurries', 'rope'],
          },
          {
            id: 'ab_a1_g_c2_p2',
            english:
              'Together with two kids from the second floor, she moves all the pots behind the low wall. Not a single green leaf breaks during the storm.',
            arabic:
              'بمساعدة طفلين من الطابق الثاني، تنقل جميع الأصص خلف الجدار المنخفض. ولم تنكسر ورقة خضراء واحدة خلال العاصفة.',
            keyVocabulary: ['low wall', 'leaf', 'storm'],
          },
        ],
        reflectionPrompt:
          'How do neighbors help each other in your building or street? Share one short example.',
      },
      {
        id: 'ab_a1_g_c3',
        chapterNumber: 3,
        title: 'First Yellow Lemons',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a1_g_c3_p1',
            english:
              'Two months later, the little tree grows seven bright yellow lemons. Karim sets up folding chairs, and everyone brings cold water, fresh mint, and sweet biscuits.',
            arabic:
              'بعد شهرين، تثمر الشجرة الصغيرة سبع ليمونات صفراء زاهية. يجهز كريم كراسي قابلة للطي، ويحضر الجميع ماءً بارداً ونعناعاً طازجاً وبسكويتاً حلواً.',
            keyVocabulary: ['bright yellow', 'folding chairs', 'biscuits'],
          },
          {
            id: 'ab_a1_g_c3_p2',
            english:
              'Drinking fresh lemonade under the evening stars, the neighbors realize the empty roof has become their favorite room in the whole building.',
            arabic:
              'أثناء شرب عصير الليمون الطازج تحت نجوم المساء، يدرك الجيران أن السطح الفارغ أصبح غرفتهم المفضلة في المبنى كله.',
            keyVocabulary: ['realize', 'favorite', 'evening stars'],
          },
        ],
        reflectionPrompt:
          'Name 4 foods or drinks you would bring to a rooftop neighborhood picnic!',
      },
    ],
  },
  {
    id: 'ab_a2_backpack',
    title: 'The Missing Blue Backpack',
    subtitle: 'Two friends retrace their steps across the city market to solve a travel puzzle.',
    narrator: 'Tariq & Lina',
    cefrLevel: 'A2',
    genre: 'City Adventure',
    chapters: [
      {
        id: 'ab_a2_c1',
        chapterNumber: 1,
        title: 'Last Stop at Central Market',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_a2_c1_p1',
            english:
              'Last Saturday afternoon, Lina and her cousin Tariq took the underground train to Central Market. They wanted to buy spices, fresh fruit, and a birthday gift.',
            arabic:
              'بعد ظهر السبت الماضي، استقلت لينا وابن عمها طارق قطار الأنفاق إلى السوق المركزي. أرادا شراء التوابل والفاكهة الطازجة وهدية عيد ميلاد.',
            keyVocabulary: ['underground', 'spices', 'gift'],
          },
          {
            id: 'ab_a2_c1_p2',
            english:
              'When they stopped for lemon juice, Lina reached for her blue backpack—and froze. Inside were her camera, her train pass, and a handmade scarf.',
            arabic:
              'عندما توقفا لشرب عصير الليمون، مدّت لينا يدها نحو حقيبتها الزرقاء فتجمدت في مكانها. كانت بداخلها كاميرتها وتذكرة القطار ووشاح مصنوع يدوياً.',
            keyVocabulary: ['reached for', 'froze', 'handmade'],
          },
          {
            id: 'ab_a2_c1_p3',
            english:
              "'Don't panic,' Tariq told her calmly. 'Let's retrace every shop we visited in the last twenty minutes.'",
            arabic:
              'قال لها طارق بهدوء: «لا تقلقي، دعينا نتتبع خطواتنا في كل متجر زرناه خلال العشرين دقيقة الماضية».',
            keyVocabulary: ["Don't panic", 'retrace'],
          },
        ],
        reflectionPrompt:
          "Retell what happened in past tense ('took', 'stopped', 'froze') without looking at the screen!",
      },
      {
        id: 'ab_a2_c2',
        chapterNumber: 2,
        title: 'The Spice Stall Clue',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_a2_c2_p1',
            english:
              "At the spice stall, the shopkeeper pointed toward the bakery across the alley. 'I saw a girl in a yellow jacket pick up a blue bag by mistake!'",
            arabic:
              'في كشك التوابل، أشار البائع نحو المخبز عبر الزقاق قائلاً: «رأيت فتاة ترتدي سترة صفراء تلتقط حقيبة زرقاء عن طريق الخطأ!».',
            keyVocabulary: ['pointed toward', 'by mistake'],
          },
          {
            id: 'ab_a2_c2_p2',
            english:
              'Minutes later, both girls laughed when they swapped their identical backpacks back. Lina promised to tie a bright ribbon on hers before the next trip.',
            arabic:
              'بعد دقائق، ضحكت الفتاتان عندما تبادلتا الحقيبتين المتطابقتين. ووعدت لينا بربط شريط ملون على حقيبتها قبل الرحلة القادمة.',
            keyVocabulary: ['identical', 'swapped'],
          },
        ],
        reflectionPrompt:
          'Have you ever lost something and found it in a surprising place? Tell your group in 3 past-tense sentences.',
      },
      {
        id: 'ab_a2_c3',
        chapterNumber: 3,
        title: 'The Ribbon Trick',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a2_c3_p1',
            english:
              'Before catching the evening train home, Lina bought an orange ribbon at a tiny button shop and tied a double bow on her backpack handle.',
            arabic:
              'قبل اللحاق بقطار المساء للعودة إلى المنزل، اشترت لينا شريطاً برتقالياً من متجر أزرار صغير وربطت عقدة مزدوجة على مقبض حقيبتها.',
            keyVocabulary: ['handle', 'double bow', 'catching'],
          },
          {
            id: 'ab_a2_c3_p2',
            english:
              "The girl in the yellow jacket had also bought a green ribbon for her bag, and the two new friends promised to meet again at the market next month.",
            arabic:
              'كما اشترت الفتاة ذات السترة الصفراء شريطاً أخضر لحقيبتها، ووعدت الصديقتان الجديدتان بالالتقاء مجدداً في السوق الشهر القادم.',
            keyVocabulary: ['promised', 'next month'],
          },
        ],
        reflectionPrompt:
          'What small habit helps you keep track of important travel items like keys, bags, or tickets?',
      },
    ],
  },
  {
    id: 'ab_a2_bakery',
    title: 'The Secret Saffron Recipe',
    subtitle: 'Two siblings race against the clock to recreate their grandmother’s famous festival cake.',
    narrator: 'Rami & Salma',
    cefrLevel: 'A2',
    genre: 'Family & Food',
    chapters: [
      {
        id: 'ab_a2_bk_c1',
        chapterNumber: 1,
        title: 'The Stained Notebook Page',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_a2_bk_c1_p1',
            english:
              'Every spring festival, Salma and Rami baked their grandmother’s golden saffron cake. This year, however, a splash of tea hid the final measurement on the handwritten card.',
            arabic:
              'في كل مهرجان ربيعي، كانت سلمى ورامي يخبزان كعكة الزعفران الذهبية الخاصة بجدتهما. لكن هذا العام، أخفت بقعة شاي المقدار الأخير على البطاقة المكتوبة بخط اليد.',
            keyVocabulary: ['handwritten', 'measurement', 'splash'],
          },
          {
            id: 'ab_a2_bk_c1_p2',
            english:
              "Was it one teaspoon of cardamom or half a tablespoon of orange blossom water? Rami checked the kitchen clock—the neighbors would arrive in ninety minutes!",
            arabic:
              'هل كانت ملعقة صغيرة من الهيل أم نصف ملعقة كبيرة من ماء الزهر؟ نظر رامي إلى ساعة المطبخ؛ سيصل الجيران خلال تسعين دقيقة!',
            keyVocabulary: ['cardamom', 'kitchen clock', 'arrive'],
          },
        ],
        reflectionPrompt:
          'Describe a traditional family dish or dessert you love and list 4 ingredients inside it.',
      },
      {
        id: 'ab_a2_bk_c2',
        chapterNumber: 2,
        title: 'Two Mini Test Pans',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_a2_bk_c2_p1',
            english:
              "Instead of guessing on one giant cake, Salma suggested a smart experiment: 'Let's bake two small test muffins using different spices and compare the aroma.'",
            arabic:
              'بدلاً من التخمين في كعكة كبيرة واحدة، اقترحت سلمى تجربة ذكية: «دعنا نخبز فطيرتين صغيرتين بتوابل مختلفة ونقارن الرائحة».',
            keyVocabulary: ['experiment', 'compare', 'aroma'],
          },
          {
            id: 'ab_a2_bk_c2_p2',
            english:
              'Twelve minutes later, the sweet scent of warm citrus and saffron filled the hallway. One bite told them immediately that test pan B was the exact childhood flavor.',
            arabic:
              'بعد اثنتي عشرة دقيقة، ملأت الرائحة الحلوة للحمضيات الدافئة والزعفران الممر. لقمة واحدة أخبرتهما فوراً أن الصينية (ب) هي نكهة الطفولة تماماً.',
            keyVocabulary: ['scent', 'immediately', 'flavor'],
          },
        ],
        reflectionPrompt:
          'Explain how you solved a problem by testing two small ideas first instead of risking everything at once.',
      },
      {
        id: 'ab_a2_bk_c3',
        chapterNumber: 3,
        title: 'Golden Slices on the Table',
        durationMin: 3,
        paragraphs: [
          {
            id: 'ab_a2_bk_c3_p1',
            english:
              'Just as the doorbell rang, Rami dusted powdered sugar over the warm golden cake and wrote the missing line cleanly in a brand-new recipe binder.',
            arabic:
              'تماماً عندما رن جرس الباب، رش رامي السكر البودرة فوق الكعكة الذهبية الدافئة وكتب السطر المفقود بوضوح في دفتر وصفات جديد.',
            keyVocabulary: ['doorbell', 'powdered sugar', 'binder'],
          },
          {
            id: 'ab_a2_bk_c3_p2',
            english:
              'Their grandmother smiled after her first forkful and winked, "You didn’t just copy my recipe—you became real bakers today."',
            arabic:
              'ابتسمت جدتهما بعد أول قضمة وغمزت قائلة: «لم تنسخا وصفتي فحسب، بل أصبحتما خبازَين حقيقيين اليوم».',
            keyVocabulary: ['forkful', 'winked', 'real bakers'],
          },
        ],
        reflectionPrompt:
          'Imagine presenting a dish to guests in English—write or say a 2-sentence welcome!',
      },
    ],
  },
  {
    id: 'ab_b1_train',
    title: 'Midnight Train to Alexandria',
    subtitle: 'A conversation with a stranger turns a delayed train ride into a turning point.',
    narrator: 'Nadia',
    cefrLevel: 'B1',
    genre: 'Drama & Travel',
    chapters: [
      {
        id: 'ab_b1_c1',
        chapterNumber: 1,
        title: 'Platform Four Delay',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b1_c1_p1',
            english:
              'Rain tapped steadily against the station roof as the loudspeaker announced a forty-minute delay. Most passengers sighed, yet Nadia opened her sketchbook instead of checking her phone.',
            arabic:
              'طرق المطر بثبات على سقف المحطة بينما أعلن مكبر الصوت عن تأخير أربعين دقيقة. تنهد معظم المسافرين، لكن نادية فتحت دفتر رسمها بدلاً من تفقد هاتفها.',
            keyVocabulary: ['steadily', 'announced', 'sketchbook'],
          },
          {
            id: 'ab_b1_c1_p2',
            english:
              "An elderly architect sitting across from her noticed the bridge she was drawing. 'You captured the perspective remarkably well,' he remarked, offering her a cup of hot ginger tea.",
            arabic:
              'لاحظ مهندس معماري مسن يجلس مقابلها الجسر الذي كانت ترسمه، وقال: «لقد التقطتِ المنظور ببراعة لافتة»، ثم قدم لها كوباً من شاي الزنجبيل الساخن.',
            keyVocabulary: ['perspective', 'remarkably', 'remarked'],
          },
        ],
        reflectionPrompt:
          'Discuss: When a plan gets delayed, how do you turn wasted time into something creative?',
      },
      {
        id: 'ab_b1_c2',
        chapterNumber: 2,
        title: 'Stories Along the Coast',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b1_c2_p1',
            english:
              'Once the midnight train finally pulled out of the station, the architect shared stories of designing waterfront libraries forty years earlier. Nadia scribbled notes along the margins of her bridge drawing.',
            arabic:
              'وبمجرد أن انطلق قطار منتصف الليل أخيراً من المحطة، شارك المهندس المعماري قصصاً عن تصميم مكتبات مطلة على البحر قبل أربعين عاماً. فدوّنت نادية ملاحظات على هوامش رسمتها.',
            keyVocabulary: ['waterfront', 'margins', 'scribbled'],
          },
          {
            id: 'ab_b1_c2_p2',
            english:
              'When she admitted she felt nervous about her upcoming design portfolio interview, he asked her to pitch her favorite project right there over the rhythm of the rails.',
            arabic:
              'وعندما اعترفت بتوترها بشأن مقابلة ملف أعمالها التصميمي المقبلة، طلب منها أن تعرض مشروعها المفضل هناك على إيقاع سكة الحديد.',
            keyVocabulary: ['portfolio', 'upcoming', 'rhythm'],
          },
        ],
        reflectionPrompt:
          'Practice a 30-second elevator pitch about a project or skill you are proud of.',
      },
      {
        id: 'ab_b1_c3',
        chapterNumber: 3,
        title: 'Sea Breeze at Dawn',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b1_c3_p1',
            english:
              'As pale sunlight touched the Mediterranean harbor, the train rolled into Alexandria. Before stepping onto the platform, the architect handed Nadia a crisp business card with a small handwritten note.',
            arabic:
              'ومع ملامسة ضوء الفجر الشاحب لميناء البحر المتوسط، وصل القطار إلى الإسكندرية. وقبل أن يخطو إلى الرصيف، سلّم المهندس نادية بطاقة عمل أنيقة وعليها ملاحظة قصيرة بخط يده.',
            keyVocabulary: ['harbor', 'platform', 'crisp'],
          },
          {
            id: 'ab_b1_c3_p2',
            english:
              "It read: 'Good designers draw buildings; great designers notice people. Call our studio on Monday.' Nadia smiled—the forty-minute delay had changed her entire year.",
            arabic:
              'كان مكتوباً فيها: «المصمم الجيد يرسم المباني، والمصمم العظيم يلاحظ الناس. اتصلي بمكتبنا يوم الاثنين». ابتسمت نادية؛ فقد غيّر تأخير الأربعين دقيقة عامها بأكمله.',
            keyVocabulary: ['entire', 'notice', 'stepped onto'],
          },
        ],
        reflectionPrompt:
          'Has a random delay or unexpected detour ever led you to meet someone memorable?',
      },
    ],
  },
  {
    id: 'ab_b1_radio',
    title: 'Late-Night Campus Radio',
    subtitle: 'A quiet student finds his voice hosting an improvised bilingual question hour.',
    narrator: 'Layla & Sami',
    cefrLevel: 'B1',
    genre: 'Campus & Media',
    chapters: [
      {
        id: 'ab_b1_rd_c1',
        chapterNumber: 1,
        title: 'The Empty Studio Chair',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b1_rd_c1_p1',
            english:
              'Sami usually preferred fixing audio cables behind the glass booth rather than speaking into the microphone. Yet when the regular host caught a sudden flu, the station manager pointed straight at him.',
            arabic:
              'كان سامي يفضل عادة إصلاح كابلات الصوت خلف الزجاج بدلاً من التحدث في الميكروفون. لكن عندما أصيب المذيع المعتاد بنزلة برد مفاجئة، أشارت مديرة المحطة إليه مباشرة.',
            keyVocabulary: ['audio cables', 'booth', 'sudden'],
          },
          {
            id: 'ab_b1_rd_c1_p2',
            english:
              "With only three minutes before going live, Sami wrote two words on a sticky note: 'Stay curious.' He adjusted his headphones and pressed the red ON AIR switch.",
            arabic:
              'ومع بقاء ثلاث دقائق فقط على البث المباشر، كتب سامي كلمتين على ورقة لاصقة: «ابقَ فضولياً». ثم عدّل سماعاته وضغط على زر البث الأحمر.',
            keyVocabulary: ['going live', 'adjusted', 'curious'],
          },
        ],
        reflectionPrompt:
          'What advice would you write on a sticky note before giving a live talk in English?',
      },
      {
        id: 'ab_b1_rd_c2',
        chapterNumber: 2,
        title: 'Callers From Three Cities',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b1_rd_c2_p1',
            english:
              'Instead of reading a stiff script, Sami invited listeners to call in with one English idiom they found confusing. The very first caller asked why people say "break a leg" before a show.',
            arabic:
              'وبدلاً من قراءة نص جامد، دعا سامي المستمعين للاتصال وسؤال عن مصطلح إنجليزي يجدونه محيراً. وسأل أول متصل عن سبب قول «اكسر ساقاً» قبل العرض.',
            keyVocabulary: ['stiff script', 'confusing', 'idiom'],
          },
          {
            id: 'ab_b1_rd_c2_p2',
            english:
              'Laughing nervously at first, Sami explained the theater origin in clear English, added a funny Arabic comparison, and watched the phone lines light up with five new callers.',
            arabic:
              'ضحك سامي بتوتر في البداية، ثم شرح أصل التعبير المسرحي بإنجليزية واضحة وأضاف تشبيهاً عربياً طريفاً، وشاهد خطوط الهاتف تضيء بخمسة متصلين جدد.',
            keyVocabulary: ['origin', 'comparison', 'light up'],
          },
        ],
        reflectionPrompt:
          'Pick one English idiom and explain what it literally says vs. what it actually means.',
      },
      {
        id: 'ab_b1_rd_c3',
        chapterNumber: 3,
        title: 'The Midnight Encore',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b1_rd_c3_p1',
            english:
              'By midnight, Sami was no longer glancing at the studio clock. He closed the broadcast with a listener’s riddle and thanked everyone who practiced a new sentence out loud tonight.',
            arabic:
              'وبحلول منتصف الليل، لم يعد سامي ينظر إلى ساعة الاستوديو. واختتم البث بلغز من أحد المستمعين وشكر كل من تمرّن على جملة جديدة بصوت عالٍ تلك الليلة.',
            keyVocabulary: ['glancing', 'broadcast', 'riddle'],
          },
          {
            id: 'ab_b1_rd_c3_p2',
            english:
              'The next morning, the campus bulletin asked if "Midnight Word Hour" could become a permanent Friday show—and Sami kept the faded sticky note taped beside his mic.',
            arabic:
              'في صباح اليوم التالي، طلبت نشرة الجامعة أن يصبح «برنامج ساعة الكلمة الليلية» فقرة دائمة كل جمعة، واحتفظ سامي بالورقة اللاصقة ملصقة بجانب الميكروفون.',
            keyVocabulary: ['permanent', 'bulletin', 'faded'],
          },
        ],
        reflectionPrompt:
          'If you hosted a 15-minute club podcast, what segment would you run every week?',
      },
    ],
  },
  {
    id: 'ab_b2_studio',
    title: 'The Pop-Up Studio Bet',
    subtitle: 'Can four friends turn an empty bookstore into a thriving weekend English club in 48 hours?',
    narrator: 'Zaid & Friends',
    cefrLevel: 'B2',
    genre: 'Entrepreneurial Story',
    chapters: [
      {
        id: 'ab_b2_c1',
        chapterNumber: 1,
        title: 'Forty-Eight Hours on the Clock',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b2_c1_p1',
            english:
              'When the old corner bookstore closed for renovations, its owner made Zaid a bold offer: if his study group could host a lively cultural evening by Saturday, they could use the space rent-free all summer.',
            arabic:
              'عندما أغلقت مكتبة الزاوية القديمة للتجديد، قدم مالكها لزيد عرضاً جريئاً: إذا استطاعت مجموعته استضافة أمسية ثقافية حيوية بحلول السبت، فيمكنهم استخدام المكان مجاناً طوال الصيف.',
            keyVocabulary: ['renovations', 'bold offer', 'rent-free'],
          },
          {
            id: 'ab_b2_c1_p2',
            english:
              'At first, pulling it off seemed like a long shot. They had zero budget, mismatched chairs, and barely two days to spread the word across campus.',
            arabic:
              'في البداية، بدا إنجاز ذلك أمراً بعيد المنال؛ فلم تكن لديهم ميزانية، وكانت الكراسي غير متناسقة، ولم يكن أمامهم سوى يومين تقريباً لنشر الخبر.',
            keyVocabulary: ['pulling it off', 'a long shot', 'spread the word'],
          },
          {
            id: 'ab_b2_c1_p3',
            english:
              'Instead of panicking, each friend leaned into their strengths—one designed quirky quiz cards, another brewed spiced coffee, and by 7 p.m. Saturday, thirty strangers were laughing in English like old friends.',
            arabic:
              'وبدلاً من الذعر، استثمر كل صديق نقاط قوته؛ فصمم أحدهم بطاقات أسئلة طريفة، وأعدّ آخر القهوة المتبلة، وبحلول السابعة مساءً كان ثلاثون غريباً يضحكون بالإنجليزية كأنهم أصدقاء قدامى.',
            keyVocabulary: ['leaned into', 'brewed', 'like old friends'],
          },
        ],
        reflectionPrompt:
          "Explain the B2 idioms 'pull something off' and 'a long shot' to a friend and invent a new example!",
      },
      {
        id: 'ab_b2_c2',
        chapterNumber: 2,
        title: 'The Rainy Night Setback',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b2_c2_p1',
            english:
              'Everything ran smoothly until Friday evening, when a sudden pipe leak dampened the front window display and shorted out the fairy lights they had borrowed.',
            arabic:
              'سار كل شيء بسلاسة حتى مساء الجمعة، عندما تسبب تسرب مفاجئ في أنبوب مياه بترطيب واجهة العرض الأمامية وتعطيل أضواء الزينة المستعارة.',
            keyVocabulary: ['setback', 'dampened', 'shorted out'],
          },
          {
            id: 'ab_b2_c2_p2',
            english:
              'Rather than throwing in the towel, the team pivoted within twenty minutes: they shifted the main stage deeper among the wooden bookshelves and lit battery lanterns for a cozy mystery atmosphere.',
            arabic:
              'وبدلاً من الاستسلام، عدّل الفريق خطته خلال عشرين دقيقة: نقلوا المنصة الرئيسية إلى العمق بين أرفف الكتب الخشبية وأشعلوا فوانيس تعمل بالبطاريات لأجواء غامضة دافئة.',
            keyVocabulary: ['throwing in the towel', 'pivoted', 'atmosphere'],
          },
        ],
        reflectionPrompt:
          "Use 'throw in the towel' and 'pivot' in two sentences describing a real or fictional setback.",
      },
      {
        id: 'ab_b2_c3',
        chapterNumber: 3,
        title: 'Keys to the Summer Club',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b2_c3_p1',
            english:
              'By the final round of bilingual trivia, even the bookstore owner—who had initially planned to watch for only ten minutes—was passionately defending his team’s riddle answer.',
            arabic:
              'وبحلول الجولة الأخيرة من المسابقات ثنائية اللغة، كان حتى مالك المكتبة—الذي خطط في البداية للمشاهدة عشر دقائق فقط—يدافع بحماس عن إجابة فريقه.',
            keyVocabulary: ['initially', 'passionately', 'trivia'],
          },
          {
            id: 'ab_b2_c3_p2',
            english:
              'As the last guests left, he tossed the spare brass key onto Zaid’s desk with a grin: "You didn’t just win the bet. Welcome to your summer headquarters."',
            arabic:
              'ومع مغادرة آخر الضيوف، رمى المفتاح النحاسي الإضافي على مكتب زيد بابتسامة عريضة وقال: «لم تكسبوا الرهان فحسب؛ أهلاً بكم في مقركم الصيفي».',
            keyVocabulary: ['headquarters', 'brass key', 'grin'],
          },
        ],
        reflectionPrompt:
          'If your group got a free community studio for the summer, what weekly events would you host?',
      },
    ],
  },
  {
    id: 'ab_b2_expedition',
    title: 'Echoes Under the Red Sea',
    subtitle: 'Marine researchers explore a sunken coral arch and must communicate clearly when equipment fails.',
    narrator: 'Dr. Farah & Tarek',
    cefrLevel: 'B2',
    genre: 'Science & Adventure',
    chapters: [
      {
        id: 'ab_b2_ex_c1',
        chapterNumber: 1,
        title: 'Calibration Before Descent',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b2_ex_c1_p1',
            english:
              'At dawn, the research catamaran anchored above a limestone ridge where acoustic sensors had detected unusual currents. Dr. Farah reviewed the dive checklist while Tarek calibrated the underwater tablet.',
            arabic:
              'عند الفجر، رست القارب البحثي فوق سلسلة من الحجر الجيري حيث رصدت المستشعرات الصوتية تيارات غير معتادة. راجعت الدكتورة فرح قائمة الغوص بينما عايرة طارق اللوح الإلكتروني المقاوم للماء.',
            keyVocabulary: ['calibrated', 'currents', 'limestone'],
          },
          {
            id: 'ab_b2_ex_c1_p2',
            english:
              "'Remember,' she reminded the crew, 'precision beats speed down there. If visibility drops near the canyon wall, rely on pre-agreed hand signals and steady breathing.'",
            arabic:
              'وذكّرت الطاقم قائلة: «تذكروا أن الدقة أهم من السرعة في الأعماق. إذا انخفضت الرؤية قرب جدار الوادي، اعتمدوا على إشارات اليد المتفق عليها والتنفس المنتظم».',
            keyVocabulary: ['precision', 'visibility', 'rely on'],
          },
        ],
        reflectionPrompt:
          'Why is concise communication critical under time or environmental pressure? Give two examples.',
      },
      {
        id: 'ab_b2_ex_c2',
        chapterNumber: 2,
        title: 'The Blackout at Twenty Meters',
        durationMin: 5,
        paragraphs: [
          {
            id: 'ab_b2_ex_c2_p1',
            english:
              'Twenty meters below the surface, a school of silver fish parted around a natural stone arch covered in glowing sponges. Suddenly, the main floodlight flickered twice and went dark.',
            arabic:
              'على عمق عشرين متراً تحت السطح، انشق سرب من الأسماك الفضية حول قوس حجري طبيعي مغطى بالإسفنج المضيء. وفجأة، ومض الكشاف الرئيسي مرتين ثم انطفأ.',
            keyVocabulary: ['flickered', 'sunken arch', 'sponges'],
          },
          {
            id: 'ab_b2_ex_c2_p2',
            english:
              'Instead of rushing upward—which would risk decompression trouble—Tarek tapped his wrist backup beam, signaled "Hold position," and illuminated the guideline leading smoothly back to the boat’s anchor line.',
            arabic:
              'وبدلاً من الصعود المتسرع—الذي قد يسبب مشاكل انخفاض الضغط—شغّل طارق مصباح المعصم الاحتياطي وأشار بعلامة «اثبت في مكانك»، ثم أضاء حبل الإرشاد المؤدي بسلاسة إلى حبل مرساة القارب.',
            keyVocabulary: ['backup', 'illuminated', 'decompression'],
          },
        ],
        reflectionPrompt:
          'Contrast how an inexperienced diver might panic vs. how Tarek handled the blackout.',
      },
      {
        id: 'ab_b2_ex_c3',
        chapterNumber: 3,
        title: 'What the Sensors Recorded',
        durationMin: 4,
        paragraphs: [
          {
            id: 'ab_b2_ex_c3_p1',
            english:
              'Back on deck with warm mugs of spiced tea, the crew downloaded the acoustic logs. Hidden beneath the coral arch was a fresh underwater spring gently cooling the reef during summer heatwaves.',
            arabic:
              'وعلى سطح القارب مع أكواب دافئة من الشاي المتبل، قام الطاقم بتنزيل السجلات الصوتية. تبين أن تحت القوس المرجاني نبعاً عذباً تحت الماء يبرّد الشعاب بلطف خلال موجات الحر الصيفية.',
            keyVocabulary: ['acoustic logs', 'heatwaves', 'reef'],
          },
          {
            id: 'ab_b2_ex_c3_p2',
            english:
              'Farah marked the coordinates for long-term marine protection. "Half the discoveries in science," she smiled, "belong to teams calm enough to stay observant when the lights go out."',
            arabic:
              'حددت فرح الإحداثيات لحماية بحرية طويلة الأمد وقالت مبتسمة: «نصف الاكتشافات العلمية ينتمي إلى الفرق التي تتحلى بالهدوء الكافي للملاحظة عندما تنطفئ الأضواء».',
            keyVocabulary: ['coordinates', 'observant', 'long-term'],
          },
        ],
        reflectionPrompt:
          'Summarize the entire 3-chapter expedition in 4 fluent sentences using at least 3 B2 vocabulary words.',
      },
    ],
  },
];
