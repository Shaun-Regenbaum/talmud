/**
 * Which English words each Hebrew phrase was paired with in our own saved
 * prose, one line per phrase: hebrew|words|words.
 *
 * Read from the 46,476 paragraphs a model had already labelled by December
 * 2026, keeping pairs seen in at least four paragraphs. A pair is used only
 * where the English stands right beside that same Hebrew, so it settles where
 * the phrase starts and never adds Hebrew of its own. Plain data: edit it by
 * hand to add or drop a line.
 */
export const KNOWN_TERMS = `
אמורא|amora
תנא|tanna|baraita|tannaic
הלכתי|halachic|halachist|halachists|halakhic
סוגיא|sugya
נשיא|nasi
בית דין|court|human court|his court|his own court
קריאת שמע של ערבית|evening shema
רבנן|rabbis|sages
הלכה|binding law|halachic|halacha|midrashic halacha|halakha|halachist|legal ruling|fixed halacha|halakhic
קידושין|betrothal|kiddushin
עדים זוממין|conspiring witnesses|false witnesses|perjured witnesses
אגדי|aggadic|aggadist
גזירה שווה|verbal analogy
אב בית דין|av beit din
ערכין|valuations|fixed valuations
אמוראים|amoraim
דיני ממונות|civil law|monetary law|monetary cases|monetary matters|property law
תולדות|subcategories
רשות|optional
יצר הרע|evil inclination
חכמים|sages|rabbis
קינוי|warning|husband's warning|warns her
הקדש|consecrated property|property consecrated to the temple|temple treasury|consecration
גמרא|gemara
מחמיר|stringent
זוגות|zugot
בדיעבד|after the fact|what is valid after the fact|what is acceptable after the fact
כפרה|atonement
רגל|trampling|foot
שן|eating|tooth|its tooth
בור|pit
לכתחילה|ideal standard|ideal practice|ideal|ideally
בית המקדש|temple
אבות|primary categories|their primary categories
ברירה|retroactive designation|retroactive clarification
שור|ox
תמיד|daily offering
טהרה|ritual purity|purity
דיין|dayan
דרבנן|rabbinic|rabbinic law|rabbinic enactment
אמה העבריה|hebrew maidservant
קרן|goring|horn
שטר|document|bill of sale
ריש גלותא|exilarch
מלקות|lashes
משנה|mishnah|mishna
גיד הנשה|sciatic nerve
אגדה|aggadic|aggadah|aggadist
תנאים|tannaim
טומאה|ritual impurity|defilement|impurity
מטלטלין|movable property
גרמא|indirect causation|indirect damage|passive causation|actions that cause damage indirectly
עצרת|shavuot
כסף|money
חנק|strangulation
רבי|rabbi yehuda hanasi|rabbi
רשות הרבים|public domain
ניסוך המים|water libation
עמוד השחר|dawn
יציאה|divorce
שליח ציבור|prayer leader
תמורה|substitution|temurah
נזק שלם|full damages
דיני נפשות|capital cases
עבד עברי|hebrew slave
מומחין|expert judges
תנו רבנן|baraita
עד זומם|conspiring witness
הדלקה|lighting
צד השוה|common denominator
הויה|betrothal
קיחה|taking
בית מדרש|beit midrash|study hall
קנס|fine|fines|rabbinic penalty|penalty
רוב|majority|most|statistical majority
סיני|sinai
התראה|warning|formal warning|forewarning
שומר חנם|unpaid bailee
חלב|forbidden fat|fat
שבת|shabbat|loss of livelihood
חובה|obligatory|obligation|mandatory
ברייתא|baraita
עדים זוממים|conspiring witnesses|conspiring witness|false witnesses
קדושת הגוף|inherent sanctity|sanctity of the body|intrinsic sanctity
צרורות|pebbles|indirect damage
חזקה|presumption|possession|presumptive ownership|legal presumption
אגדתי|aggadic|aggadist
מוציא שם רע|defamer
פרסומי ניסא|publicizing the miracle
אורתא|night
אנשי כנסת הגדולה|men of the great assembly
סתירה|seclusion
ראיה|mere sight
אונס|unavoidable circumstance|unavoidable accident|coercion|unavoidable accidents|unavoidable circumstances|unavoidable delay|unavoidable obstacle|rapist
השתחוואה|prostration
ערי מקלט|cities of refuge
קרא יתירא|superfluous scriptural language
אזהרה|warning
מעשה|action|enacted custom|defined action|physical act
אש|fire
צרעת|leprosy
רוח הקודש|divine inspiration
גט|bill of divorce|get|conditional divorce|divorce
בכור|firstborn|firstborn animal|firstborn animals
לשמה|for her sake
קטורת|incense
סנהדרין|sanhedrin
רכוב|riding|rider
ממונא|monetary restitution|monetary law|monetary compensation|monetary damages|monetary cases
היזק ראייה|damage caused by sight
משיכה|pulling
הבדלה|havdalah
סקילה|stoning
פרוזבול|prosbul
הנאה|benefit|pleasure
תנא קמא|tanna kamma|baraita
שוכר|renter
בושת|humiliation
נגיחה|goring
שחיטה|slaughter
קל וחומר|kal vachomer|fortiori inference|fortiori|fortiori argument|logical inference
זביחה|slaughter|sacrifice
זריקה|sprinkling|throwing|sprinkling blood
צמצום|precise determination|precise coincidence
סוכה|sukkah
טבל|untithed produce
דאורייתא|torah law|biblical
בונה|building
צדקה|charity|righteousness
תקנות|landmark enactments
קודש|sacrificial food
ערך|valuation
תנופה|waving|waving requirement
מזיקין|harmful spirits|demons
משכן|tabernacle
שהייה|leaving
הזכרה|mentioning|mentioning rain
הנחה|placing|placement|placed
חצות|midnight|noon
שומר שכר|paid bailee
הפקר|ownerless|ownerless property
פטור|exemption|exempt
טבילה|immersion
זיקה|levirate bond
אבל|mourner
צער|pain
רשות היחיד|private domain
החזרה|returning
הבער|fire
סימנין|signs of puberty|signs
משא|carrying
בית שמאי|beit shammai
קנסא|fines|penalties
ארוסה|betrothed woman
גמילות חסדים|acts of kindness
שדה מקנה|purchased field
פרה אדומה|red heifer
פשיטי|small coins
עולה|burnt offering|burnt-offering
קיטוניות|small compartments
נגעים|leprosy|leprous marks
פדיון|redemption
חופה|wedding canopy
עקירה|lifting
מינות|heresy
אונסין|unavoidable accidents|accidents
כשורי|thick beams
מדרשי|midrashic
שדה אחוזה|ancestral field|ancestral fields
לשון הוואי|exaggerated language
עד אחד|single witness
ידים שאין מוכיחות|ambiguous intimations
אדם|man|person
תם|innocuous ox|innocuous
בת קול|heavenly voice|divine voice
קבוע|fixed|fixed item
נסכים|libations
הזמנה|designation
עולם הבא|world to come
אבר מן החי|limb from a living animal
מחשבה|intent|mere thought
אמה עבריה|hebrew maidservant
אכסדרה|portico
אירוסין|betrothal
פלוגתא|division
זקן ממרא|rebellious elder
הורדי|thin beams
קרקע|land
סברא|logical reasoning|logical argument|logical inference
חשדא|suspicion
כפל|double payment
פשיטא|obvious
חיוב|liability
מקדש|temple|man betroths
קניין|acquisition|act of acquisition
גואל הדם|blood redeemer
ביטול|nullification
שלמים|peace-offerings|peace-offering
מנה של קודש|sacred maneh
שכינה|divine presence
מסית|enticer
שואל|borrower
מוקפין|walled cities
קבלה|received tradition|collection|acceptance
עבד כנעני|canaanite slave
בידים|direct action
תמידין|daily offerings|daily burnt-offerings
מכות|lashes
ליבון|whitening
למפרע|retroactively|retroactive|retroactive impurity|retroactive acquisition
דבר שאין מתכוין|unintentional act|unintended act
מוסף|additional prayer|additional
זר|non-priest
משכון|pledge|collateral
ציצית|ritual fringes|tzitzit
עבודה זרה|idolatry|idol worship
פרזים|unwalled cities
סמיכה|ordination|formal rabbinic ordination
קנסות|fines|penalties
שבועת שוא|vain oath|false oath
חולין|non-sacred food|non-sacred animals
מוך|cloth
עלות השחר|dawn
עדות|testimony
הנהגה|leading|driving
ביאה|intercourse|sexual intercourse
אלות|curses
עיר מקלט|city of refuge
סתם משנה|anonymous mishnah|unattributed mishna
יתום|orphaned animal
תשלומי כפל|double payment
יורש|heir|inheritor
אבות נזיקין|primary categories of damage
תנאי|tannaitic|condition
תפלה|prayer
ברכת המזון|grace after meals
שוורים|beams|bulrushes|oxen
כשר|kosher
לא זו אף זו|not only this but also that
שינוי|change
ראש השנה|rosh hashanah
תיובתא|conclusive refutation
נדר|vow
אורים ותומים|urim vetummim
פטר חמור|firstborn donkey
שאלה|requesting|asking
אולם|entrance hall
תפילה בציבור|communal prayer
תקנת חכמים|rabbinic enactment
יובל|jubilee year|jubilee
פשרה|compromise
מעשר בהמה|animal tithe
מציאה|found object
חזית|border mark
סימן|mnemonic|distinguishing mark
קריאת שמע של שחרית|morning shema
כוונה|intent|intention
עמידה|standing|amidah
גילוי עריות|forbidden sexual relations
גבורות גשמים|might of the rains
דרשה|midrashic reading|derasha|midrashic|derashah
פשיעה|negligence
מוכן|prepared
ניסן|nisan
קדש|sacrificial food
עריות|forbidden sexual relations
ייבום|levirate marriage
לקוחות|purchasers
כיסוי הדם|covering blood|covering the blood
איש|man
נוד תפוח|inflated wineskin
לילי|night
שירה|song|levitical song
טמא|ritually impure|impure|impure item
מכאן ולהבא|from that point forward|prospective|prospective view
משהו|minimal amount
תורה|torah
כהן|priest
חצי שיעור|half-measure
שליח|agent
שכירות|rental
תניא|baraita
הזיקא דבידים|direct damage
מזוני|provisions
גזירות|decrees
גידין|sinews
מומר|apostate
נדרים|vows|vows of assessment
גסות הרוח|arrogance
הנץ החמה|sunrise
מידה כנגד מידה|measure-for-measure
מנוול|repulsive person
נכסים שאין להם אחריות|movable property
תפילת ערבית|evening prayer
כרביא|like a child
חצי נזק|half damages|half the damages|half-damages
חומש|fifth|additional fifth
גרירה|dragging
טיבעא|currency
סומא|blind person
גודא|wall
דרש|midrashic reading
הלכה למשה מסיני|halakha transmitted to moses from sinai|halakha le-moshe mi-sinai
מזיד|intentional|intentional misuse
היקש|juxtaposition|verbal analogy|analogy
הצד השוה|common denominator|common principle
כלי ראשון|primary vessel
תפילה|prayer
שליחות|agency
רציעה|ear-boring
הילך|here you are
גט פשוט|simple get
חלה|illness
הקדש במזיד מתחלל|intentional desacralization|intentional desecration
כלי חרס|earthenware vessels
אבידה|lost property
איכא דאמרי|alternative version
יאוש|despair
גזירה|rabbinic decree|decree
דם מן החי|blood from a living animal
טבעא|currency
דלועין|gourds
נזק|damage
נפקא מינה|practical difference|practical ramification
דירת עראי|temporary dwelling
כותי|samaritan
לשהות|leaving
בית הלל|beit hillel
ממון|monetary compensation|monetary law
תרגום|aramaic translation
פגימה|degradation
תפילת המוספין|additional prayer
תרומה טמאה|impure terumah
מלחמה|war
התראת ספק|uncertain forewarning
דמים|assessments|market value|vows of assessment|assessment
צרות העין|stinginess
פסולה|invalid
מעכשיו|from now
תשרי|tishrei
להחזיר|returning
ראייה|appearance|pilgrimage|pilgrimage appearance|pilgrimage obligation
רוח שאינה מצויה|uncommon wind
תלמוד|talmud|study
מצוה|mitzvah
אבוקה|torch
תפוח|pile
נגהי|daybreak
כתובה|marriage contract
מצות עשה|positive commandment
גזירה שוה|verbal analogy
השג יד|affordability
כרוב|cherub
דברים שבלב|unspoken intentions|unspoken matters
רוטב|gravy
כותש|pounding
תנור של עכנאי|oven of akhnai
קרבן עולה ויורד|sliding-scale offering
גנב|thieves|thief
קנין|acquisition
אורח ארעא|proper conduct
עובר|fetus
עיוני|deep analysis
קפילא ארמאה|gentile cook|non-jewish taster|gentile taster
בעל כרחה|against her will|against the woman's will
משחא טחינא|ground oil
ידות|handles|intimations
תחיית המתים|resurrection of the dead
גזלן|robber|robbers
רצופות|consecutive
אב|primary category
עבד|slave
מכה בפטיש|striking with a hammer
עולת ראייה|burnt-offering
מילחא גללניתא|coarse salt
ערבית|evening prayer
מקח וממכר|purchase
יוחסין|lineage|matters of lineage
עדי קיום|witnesses of ratification
ניחא|gentle wind
טענת בתולים|claim of non-virginity
שם|divine name
צד חמור|stringent aspect
הוצאה|carrying out
לשכת הגזית|chamber of hewn stone
מועד|forewarned|forewarned ox
חיטה|wheat
יום טוב|yom tov|festival day
סכך|organic material|roofing
גלות|exile
בין השמשות|twilight|at twilight
מקוה|ritual bath|mikveh
ערב|guarantor
פשט|plain sense
תולש|plucking
סמיכות|juxtaposition
שוגג|unintentional
מוך דחוק|tightly packed cloth
שמחה|rejoicing
רבנן בתראי|later rabbis
טרחא יתירא|excessive exertion
תשובה|repentance
דרכים|ways
ספק|uncertainty|doubt
נהר דינור|river of fire
כלאים|diverse kinds
כהנים|priests
מעשר|tithes|tithe
מופנה|extraneous|free
יבום|levirate marriage|marry her
ליסטים מזויין|armed bandit|armed bandits
הלכות|halachot
לאו|negative commandment
יד|hand
גופין מוחלקין|separate bodies|distinct bodies
קדושה|sanctity
אוקימתא|razor-sharp logical distinction
גוי שכבשתו|subdued gentile
הבלא|heat
קומץ|handful
ארז|cedar
עוף|bird
הרדוף|oleander
נעורת|tow
סיפא|latter clause
תוכחה|rebuke
קדושת דמים|monetary sanctity|sanctity that inheres in its value
מימר|temurah
ברי וברי|certain claims
תפילת השחר|morning prayer
תיקו|unresolved question|unresolved dilemma|unresolved dilemmas|unresolved|unresolved questions
צוה|commanded
שילוש|lowering
עצה טובה|good advice
יום הכיפורים|yom kippur
צרות|rival wives
גיטין|bills of divorce
בגדי כהונה|priestly garments
בני נח|noahides
עבדים|slaves
שומן|permitted fat
מפתח|'key
פאה נכרית|wig
קיבה|rennet
נימוקו עמו|logical approach
סברה|sharp logical analysis
עוקה|pit
שרצים|creeping things
פרשן|exegetist
צדיק גמור|completely righteous person
טומאה למפרע|retroactive impurity
סברא דנפשיה|his own reasoning
דעת|full intellectual capacity|full legal competence
מגע|contact|direct contact
מוספין|additional offerings
קולות|multiple 'voices
מנחה|afternoon prayer|meal-offering|afternoon offering
עבודה|tilled soil|temple service
תולדה|subcategory
יסורין של אהבה|afflictions of love
מגדף|blasphemer
מאי בינייהו|what practical difference
לשון הרע|malicious speech|evil speech
מחצלות ממש|actual mats
ישיבה|renowned academy|academy
תפילת מנחה|afternoon prayer
שימוש|serving torah scholars
נר|single candle
לחי|side post
בבעלים|with the owner
חטאת|sin-offerings|sin-offering
תורה שבעל פה|oral torah
זורק|throwing
יורדי הים|seafarers
ביצוע|compromise
שונא|enemy
קלא דלא פסיק|persistent rumor
קטן|minor
טהר יומא|day becomes pure
בהמה|domesticated animal|domesticated animals
הלל|hallel
פסולי המוקדשין|disqualified consecrated animals
דינא דגרמי|indirect damage
דעה|knowledge
נהרא ברייא|clear day
משל|parable
שלא לשמה|not for its own sake|not for her sake
שמא ושמא|uncertain claims
רשע|wicked
תפילין של ראש|head tefillin
ראש תור|triangular plot|diagonal strip
נכסים שיש להם אחריות|land
יסורין|suffering|afflictions
תכלת|blue thread|sky-blue
רוחות|winds
הגבהה|lifting|lifting it
תרומה|priestly portion|priestly dues|terumah
מוסירה|holding the reins
חזקת טהרה|presumption of purity
נפוצי|beating
סרוקי|combing
חמץ|chametz|leavened bread
כחו|direct force
דרך ארץ|proper conduct
ערך סתום|vague vow|unspecified valuation
פרשני|exegetical
עשה|positive commandment
פתח|opening period|'opening
קרבנות|offerings
אור|light|or
תשלומין|make-up period
מגונה|reprehensible
שעיר הנעשה בחוץ|outer goat
מלוה על פה|oral loan
ברייתות|baraitot|tannaitic traditions
חשד|suspicion
שמיני עצרת|eighth day of assembly|shemini atzeret
תדיר|more frequent
קנוניא|collusion
פשתן|linen
תפילת המנחה|afternoon prayer
מוקצה|set aside
אוירא|airspace
אמה של קודש|sacred cubit
מנצפך|final letters
מעיל|robe
רוח מצויה|typical wind|normal wind
אומדנא|assessment
הרווחה|profit
שה|lamb
מבוי|alleyway
גזרות|decrees
ברי|certain claim|definite claim
מחיצות הניכרות|conspicuous partitions
סמוכים|juxtaposed verses|juxtaposition
מוחזק כפרן|confirmed liar
פסח|passover|pesach|paschal lamb
אריס|tenant farmer
הזיקא דממילא|damage that occurs on its own|indirect damage
מליקה|melikah
מטין|reclining
אהל עראי|temporary tent
שמירה פחותה|reduced safeguarding
הסבה|reclining
מילואים|inauguration
פסול|disqualified|invalid|disqualified item
שיעורין|measures
נשבע|swearing falsely
מקשה|objects
הדס|myrtle
מסמרות|nails
טרשים|rocky land
איבעית אימא|alternative answer
שטרות|documents
כספים|coins
שפיכות דמים|bloodshed
נעורת של פשתן|flax tow
חרש|deaf-mute|deaf person
לימוד|studying torah
נזיפה|rebuking
רחמי|supplication
תורה שבכתב|written torah
קרביטין|straps
טרשין|rocky land|rocky fields
ריכסא|gravel
יחידים|individuals
אונאה|verbal mistreatment
פרישה|separation
עדה|congregation
אוהב|friend
מחסורייתא|missing parts
כופר|ransom
עושה כלי|making a vessel
בור של אמצע הדרך|public well
מבעה|maveh|grazer
כותל בריא|strong wall
בית ערי חומה|walled city house
בלולה|mixed one
כהן המסייע בבית הגרנות|priest assisting at the threshing floor
קורקבן|gizzard
כלי שני|secondary vessel
תלתן|fenugreek
מקרא|scripture
שמתא|excommunication|ban
בן סורר ומורה|rebellious son|stubborn and rebellious son
צונמא|hard rock|rock barrier
צורבא מרבנן|torah scholar
שביעית|sabbatical year
אימה יתירה|excessive fear
סתירת אהל|dismantling a tent
דלתות|doors
סוכה דעלמא|regular sukkah
אוהל עראי|temporary tent
שיפן|smoothing
עני|poor person
רחבה דרבים|public plaza
תפילין שבראש|head-tefillin
לפנים|inner reasoning
ישוב ארץ ישראל|settling the land of israel
גאולה|redemption
מחוברת|attached horn
קיום מקצת וביטול מקצת|partial nullification
עדים|examination cloths
עגלה ערופה|heifer
מאיס|repulsiveness
בית הבעל|field that suffices with rainwater
שבועת שקר|false oath
מצות עשה שהזמן גרמא|time-bound positive commandment
שדות|fields
חבל דגרדי|weaver's rope
הכנסה|carrying in
גוזז|shearing
עריפה|break its neck
לולב|lulav
חסון|strong
חורבה|ruin
אכסנאי|guest
חזרה|returning|retraction
סיבולת|shared meal|shared friendly meal
זוג|zug
מפתה|seducer
מעלה|special stringency|higher standard
תקנת עזרא|rabbinic enactment|ezra's enactment
צדוקים|sadducees
נדר שהודר ברבים|public vow
עלייה לרגל|pilgrimage
עמד בדין|stood in court
מחאה|protest
משנה ראשונה|earlier mishnah
נדבה|voluntary gift offering|freewill offering
כתונת|tunic
אסורייתא|bundles of reeds
יקח|takes
בית המדרש|study hall
מסותא|cloak
רביעה|bestiality
אגדן|aggadist
בינה|understanding
מגביה מציאה לחבירו|lifts a found object for another
שמיטה|sabbatical year
גמלא פרחה|fast camel
שמש|waiter
דינין|perversion of justice
סנהדרין גדולה|great sanhedrin
שניות|secondary forbidden relations
תוספת|additional sum
לשון הבאי|exaggerated language
דירת קבע|permanent dwelling
פקק החלון|window plug
פרוצות|licentious women
מסתת|chiseling|smoother|smoothing
לעולם|forever
גזל|theft
גר|convert
סוף טומאה|end of impurity
מנהג המדינה|local custom
זרע פסול|unfit offspring
זכות|merit
מנהג|customary practices|local custom
כריכות|bundles
בכורה|firstborn status|firstborn
רחבה|courtyard|large yard
שכנגדו|opposing party
מעילה|misuse|intentional misuse
שכיח|common
פסוקא פסוקא|entire verse
צפון|north
עולות|burnt-offerings
כתמים|stains
חיה|undomesticated animal|wild animal
כותל|proper wall|wall
פסיעה גסה|large strides
גולמי|unfinished needles
מעיינא|digestion
סיכתא|peg
קידושי ודאי|certain betrothal
קידושי ספק|uncertain betrothal
יראת שמים|fear of heaven
מילי דשמיא|matters of heaven
קרבן מוסף|additional offering
אין נמשכין אחר הפתילה|do not follow the wick
שיחה|conversation
טהור|pure
תיוובתא|conclusive refutation
נמטי|felt
הנאתן מרובה|great benefit
ראשי איברים|loss of limbs
משמרות|night watches|watches
זלזול|disrespect
יניק וחכים|young sage
קול|voice
יצר טוב|good inclination
יצר הטוב|good inclination
צוואות|commands
אשם|guilt-offering
טפח|handbreadth
שחרית|morning|morning prayer
צלצל|cymbal
שכבת זרע|semen
משפט|justice
דובשא דתמרי|date honey
המזיקין|demons
שוכא דארזא|cedar branch
סילתי|splinters
צד השווה|common denominator
פירות|produce
בית המנוגע|leprous house
זוממין|conspiring witnesses
אוויר|air
זיז|small ledge
אשת איש|married woman
טל|dew
שיבובי|neighbors
לא שלטא ביה עינא|eye does not dominate
קרבנות צבור|communal offerings
נסרים|planed wood
חייבי גליות|those liable for exile
הפרת נדרים|annulling vows
שיבבי|neighbors
דין|judgment|strict judgment
לאגמורי|teaching others
בית בבתי החצרים|courtyard house
לא תעשה|negative commandment
טירחא יתירא|excessive effort|excessive exertion
נערה מאורסה|betrothed young woman
בני אדם|people|ordinary people
פושע|negligent
דוקין שבעין|blemishes on the cornea
אמוראי|amoraic
שלא כדרכה|irregular intercourse
מזונות|sustenance
שמושה|serving torah scholars
שלום|peace
מעיקרא|from the outset
סוטה|sotah
וסת|fixed cycle
מנהיג|leading
עין יפה|generous eye
בית הכנסת|synagogue
חציו עבד וחציו בן חורין|half-slave half-freeman
הרהור עבירה|sinful thoughts
ראשי אברים|loss of limbs
שבורה|broken animal
פצימין|posts
עביד איניש דינא לנפשיה|take justice into his own hands
קוניא|glazed earthenware vessels
מושיט|passing
פגם משפחה|family disgrace
מצטרף|combines
שידה תיבה ומגדל|or cabinet
אהל זרוק|movable tent
בתי החצרים|courtyard houses
גבורה|might|god's strength
נזקי גופו|personal injury
מין|heretic
כינויים|substitutes
גט מקושר|folded get
עיקר הרגל|main festival day
תפילין|tefillin
חזה ושוק|breast and thigh
חגיגה|festival peace-offering
לפי דמים|by value
בית השלחין|field that requires irrigation|irrigated fields|thirsty field
כריתות|complete severance
שימור|protection
ישראל מומר|jewish apostate
תינוקות של בית רבן|young children
סגן הכהנים|deputy high priest
מיצוי|mitsuy
בית קדשי הקדשים|holy of holies
ערכים|valuations
שטרא|written document
סמכא דעתיה|buyer's reliance
חורג|stepson
ראש חודש|rosh chodesh
קריאת שמע|shema
סייג|fence
בהמה טמאה|non-kosher animal
גרמי|indirect causation|indirect damage
צאת הכוכבים|nightfall
שבות|rabbinic decree|rabbinic prohibition
אוקומי אילנא|preserves the tree
תנא דידן|our tanna
שופר|shofar
פאר|splendor
קדשים|sacrificial animals|consecrated items
אהבה רבה|ahavah rabbah
ותיקין|pious
מגרש|open land
קפילא|gentile cook
בשר בחלב|meat in milk
זוזי|coins
מלוה הכתובה בתורה|debt written in the torah|loan written in the torah
יחיד|individual
עמרניתא|fibrous bark
גדנפא|upturned edge
מתנות|priestly gifts
רב|rav
קדשי בדק הבית|animals consecrated for temple maintenance
שבע מצוות בני נח|noahide laws
קרקעות|land
מים שאובין|drawn water
שומא|court seizure|appraisal
ציר|brine
שעיר הנעשה בפנים|inner goat
שאלה בבעלים|borrowing with the owner
אבר|limb itself
אונן|acute mourning
דור אחר|later generation
זקינה|old field
לטמא|to render impure
לפסול|to disqualify
חיפוש|searching
על תנאי|on condition
ליסטים מזוין|armed bandits
הכושל|weakest
כרם|vineyard
למקח וממכר|commerce|buying and selling
חורוור|white spots
תוקפא וניחותא|harshness and gentleness
ספק דדבריהם|doubtful one
כרך|walled city
למלאות|drawing water
תחנונים|personal supplications
כותל משופע|inclined wall
סמוכין|juxtaposed verses|adjacent verses
כהן גדול|high priest
מקבל|receiving
קידוש החודש|sanctification of the new moon|calendar sanctification
אושפיזיה|his lodging
רפוי|medical expenses
מילי דידיה|personal matters
צנועות|virtuous women
שאול|grave|borrowed lulav
עבות|leafy|thick
כשרתא|fresh oil
דיה שעתה|her time is sufficient
אלפסין חרניות|unfinished clay vessels
מדיחי עיר הנדחת|inciters of an apostate city
קדושת פה|mere verbal sanctity
פסקים|legal rulings
קיר|wall
ערלה|orlah
בעלי קבין|those with wooden legs
קטנה|minor
שוה כסף|money's worth
לישני|variant traditions
תחילת טומאה|beginning of impurity
במשהו|any amount
בקעה|field
סירוגין|counting with interruptions
חדתי|new' ruin
גחלי רתמים|coals of broom
המרה|temurah
בתולה|virgin
שעירים|demons
שאינה עבודה|untilled soil
דברים|matters
מדרש|midrashic reading|midrashic
סטיו כפול|double portico
עת רצון|time of favor
מחיצת הכרם|vineyard partition
אנסים|oppressors
בשר|meat
אסמכתא|scriptural support|mere support
חרוץ|crack
קנאה|jealousy
כחל|cooked udder
מן העלייה|superior-quality property
מצטרפות|join together
טומאה סרוחה|repulsive impurity
חצוצרות|trumpets
דברי תורה|words of torah
מוקדשין|sacrificial animals
בוכאני|pestles
קרובי האם|maternal relatives
קלא|public reputation
הכל|everyone
מלא|full
חסר|deficient
בתחילה|early period
מפולת|collapse
פסיוני|pheasant
משוח מלחמה|priest anointed for war
נחתום|baker
אומד|estimation
שקולין|equally balanced
מנסך|libation
דבר אחר|alternative interpretation
מקדח גדול|large drill
מאני דקוניא|glazed earthenware vessels
סופרים|early sages
בפרהסיא|public rebuke
סותר|demolishing
אסא מצראה|egyptian myrtle
חצר|courtyard
אדם חשוב|important person
מבלבליתא|cataracts
דרך|way
ראש ישיבה|head of the academy
ברזיליה|his own assistant
פיטפוטי כירה|small stove ledge
תחילתו בפשיעה וסופו באונס|negligence followed by accident
דוכן|platform
צואות|commands
סתרי עריות|concealed laws
מחיצה|partition
בית דין של מעלה|heavenly court
מבוי עקום|crooked alleyway
עניבה|bow
מנין הראוי|proper counting
מום|blemish
קמור|arched over
נידוי|excommunication|ban
הכרזה|public announcement|public proclamation
קידוש|sanctification
עבודת כוכבים|idolatry
יממא|day
תנורו של עכנאי|oven of akhnai
שבח|appreciation
אחרים|acherim
צמר טווי|spun wool
סוכה מעליא|proper sukkah
לחין|moist
הרצאת מעות|counting money
בריה בפני עצמה|distinct entity
להבא|prospective impurity
צררי|hidden bundles
כלים|vessels
כל שהוא|any amount
דוולא|bucket
שבישא|vine shoot
שטרי פסיקתא|engagement terms
מרצע|awl
כוי|hybrid
פתיחא|potsherd
לקולא|lenient view
חלי|sweet
שינוי החוזר|reversible change
סכנה|danger
בית עולמים|temple
בדק הבית|temple maintenance
יתרת|extra digit
סגן|deputy
פיגול|piggul
אי נמי|alternative resolution
אבידתא|lost item
אב הטומאה|primary source of impurity
תפילת שבת|sabbath prayer
שינוי קודש|change of sanctity
אספלידא|portico
פחות מבן חודש|less than a month old
יפת תואר|beautiful captive woman
אבילות|mourning
מתקיף|objects
אכסנאי דאקראי|chance guest
סמפון|hidden defect
שינוי דרבנן|reversible change
גמלא פרחא|flying camel
מינים|minim
פסולי יוחסין|disqualifications of lineage|lineage disqualifications
שמדא|persecution
כל|all
בעולה|non-virgin
רחבה דיחיד|private plaza
כח כחו|indirect force
קרצוף|scratching
קידור|scraping
זיבורא|hornet
לול|skylight
סוגיות|sugyot
לסטים מזויין|armed bandit
אגב ארעייהו|together with the land
זוהמא|foul smell
שריפה|burning
עבודת פנים|inner service
ניסוך|libation
הלכיסט|halachist
טירחא|excessive exertion
קרנא|principal
פירא|fruit
בגידה|betrayal
רובא|majority
מים|water
כיסופא|embarrassment
בידי שמים|divine punishment
לישנא אחרינא|alternative version
העלאה בנגידא|necromancy
העולם הזה|this world
עמי הארץ|amei ha'aretz
לימד|taught
כלי שטף|wooden vessels
אסור|forbidden
מת|corpse
הכא|here
תלושה|detached horn
עצים של בבל|babylonian wood
אוהל|tent
קריבה בעלמא|any closeness
צבע|dyeing
לילה|night
שעת כפרה|time of atonement
רשויות|domains
הרחקה|distance
סנהדרי גדולה|great sanhedrin
צבור|community
קינוח|wiping
הדחה|rinsing
מלאכה|agricultural labor
הרהור|mental recitation
תפילת יחיד|individual prayer
לאו שאין בו מעשה|prohibition without an action
חבר|colleague
עור|blindness
דק|cataract
בודיא|reeds
הלך|went
עבד ואמה|canaanite slave
חלוט|permanently forfeited
אלמנה|widow
גרושה|divorcee
בעלי אמנה|men of faith
פיו|admission
פשתים|linen
סודרא|scarf
יום הכניסה|day of assembly
פירות מפוזרין|scattered produce
נקנית|woman is acquired
כלי קוניא|glazed earthenware vessels
עולת נדבה|voluntary burnt offering
תפלה קצרה|short prayer
תוכחה לשמה|rebuke for its own sake
חטא|sin
זכרות|male organ
נותר|leftover sacrificial meat
כזית|olive's bulk
שעבוד|lien
רב מובהק|primary teacher
כובש את נבואתו|suppresses his prophecy
משחא כבישא|pickled oil
חוץ לחומה|outside the wall
חצות לילה|midnight
מתקן|repairing
נישואין|marriage
מאחוריו|on the back
פסק|definitive legal ruling
אצולי טינוף|preventing soiling
דברים של צינעא|private mourning practices
זקנים|elders
אסימון|unminted coin
מיתיבי|objects
קושיא דאביי|abaye's difficulty
לפני לפנים|even deeper reasoning
פרנסה|sustenance
כהיותא|total blindness
מוחלת|forgives
מורדת|rebels
פריצים|immoral
רגלים|festivals
משלים|parables
חוורי|whitening
כברויי|sifting
מום קבוע|permanent blemish
מילה|circumcision
שור הנסקל|stoned ox
מלוה|loan
מחק|leveler
`;

/** One-word names of people and places. Unlike a term, a name found beside its
 *  Hebrew is written in Hebrew everywhere on the page. */
export const KNOWN_NAMES = `
רבא|rava|rabbah
פומבדיתא|pumbedita
יבנה|yavneh
אביי|abaye
בבל|bavel|babylonia
רשי|rashi
שמואל|shmuel
סורא|sura
נהרדעא|nehardea|neharde'a
מחוזא|mahoza|mechoza|mahuza|meḥoza
לוד|lod|lydda
טבריה|tiberias
אושא|usha
רבינא|ravina
עולא|ulla
מאירי|meiri
רבה|rabbah|rava|rabba
שמאי|shammai
הלל|hillel
ריטבא|ritva
תוספות|tosafot
רשבא|rashba
ציפורי|sepphoris|tzippori
נרש|naresh
ביתר|beitar
ריף|rif
רמבן|ramban
אליהו|elijah|eliyahu
רבין|ravin
סומכוס|sumakhos|sumchus|sumkhos
טבריא|tiberias
אמימר|ameimar
סוריא|syria
שושן|shushan
פקיעין|peki'in
מצרים|egypt
נציבין|netzivin|nisibis
ברוריא|beruriah|bruriah
קיסרין|caesarea
רבנאי|ravnai
לוי|levi
ירושלים|jerusalem
קיסרי|caesarea
זכריה|zechariah
שילה|shiloh
מואב|moab
חגי|haggai
צור|tyre
עכו|akko
חזקיהו|hezekiah
קרנא|karna
בריבי|baribi
משה|moses
רפרם|rafram
רומי|rome
מהרם|maharam
מהרשא|maharsha
ערכין|arakhin
אשקלון|ashkelon
ראה|ra'ah
עכברא|akbara
עלי|eli
חולין|chullin
אחיתופל|achitofel
הגרוניא|hagronya
רקם|rekem
יהושע|joshua
פרס|persia
אהרן|aaron
ישעיהו|isaiah
סיכרא|sikhra
עימאום|emmaus
שמעיה|shemaya
כתיים|kittim
אלכסא|aleksa
ספרי|sifrei
ידים|yadayim
אבידן|avidan
שילא|sheila
קדר|kedar
ריבא|riva
פלוסין|pelusium
זעירי|ze'eiri
דומה|duma
כוש|cush
סרטיא|sartya
רפידים|rephidim
`;
