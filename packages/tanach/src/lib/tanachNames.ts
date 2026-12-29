/**
 * Tanach's own names and standing words, with their Hebrew, for the shared
 * formatter (docs/prose.md). A note that says "Moses" is shown as "משה (Moses)"
 * the first time in a paragraph and "משה" after that, as the Talmud reader does
 * with its sages.
 *
 * One line each: hebrew | English | French | Spanish | Russian | Italian, with
 * "/" between spellings. Russian lists the dictionary form; its other cases are
 * worked out below. An empty column means that language keeps its own word.
 *
 * What belongs here: a person, a place, or a word a teacher would say in Hebrew
 * whatever language the class is in. What does not:
 *   - a name with two Hebrew forms. Haran is חרן (the city) and הרן (Abraham's
 *     brother), and the formatter cannot tell which is meant.
 *   - a name another name on the list would be taken for. The formatter treats
 *     a doubled letter as one, so Russian has Авраам and not Аврам.
 *   - a name that is also a common word in that language. Spanish has no Dan
 *     ("they give") and no Amán ("aman", they love), and Russian no Дан.
 *   - an ordinary word that is often something else, like "offering him" or
 *     "a blessing". The Parsha drawer has its own words for those.
 *
 * tests/tanach-names.test.ts checks every line against the words of Tanach.
 */

import type { ContentLang } from '@corpus/core/cache/lang';
import type { ProseItem } from '@corpus/core/text/prose';

/** People and places. Matched only with a capital letter. */
export const NAMES = `
אדם|Adam|Adam|Adán|Адам|Adamo
חוה|Eve/Chava/Chavah|Ève/Eve|Eva/Javá|Хава/Ева/Хавва|Eva
קין|Cain|Caïn|Caín/Káin|Каин|Caino
הבל|Abel|Abel/Hével|Abel/Hével|Авель/Эвель/Хевель|Abele
שת|Seth|Seth|Set/Shet|Сиф/Шет|Set/Sceth
חנוך|Enoch|Hénoch/Énoch/Hénoc|Enoc/Janoj|Енох/Ханох|Enoch/Hhanòch
נח|Noah|Noé|Noé/Noaj/Nóaj|Ной/Ноах|Noè
שם|Shem|Sem|Sem/Shem|Шем/Сим|Sem/Scem
יפת|Japheth|Japhet|Jafet/Iafet|Йефет/Иафет|Iafet/Jèfeth
אברם|Abram|Abram|Abram/Avram||Abram
אברהם|Abraham/Avraham|Abraham/Avraham|Abraham/Avraham|Авраам/Авраhам|Abramo/Abraham
שרי|Sarai|Saraï|Sarai|Сарай|Sarai
שרה|Sarah|Sara|Sara/Sará|Сара|Sara
לוט|Lot|Loth/Lot|Lot|Лот|Lot
הגר|Hagar|Agar/Hagar|Hagar/Agar|Агарь/Агар|Agar
ישמעאל|Ishmael/Yishmael|Ismaël/Ichmaël|Ismael/Ishmael|Измаил/Ишмаэль|Ismaele/Ismael
יצחק|Isaac/Yitzchak/Yitzhak|Isaac/Yits'hak|Isaac/Itzjac/Itzjak/Yitzjak|Ицхак/Исаак|Isacco/Yitzchak
אליעזר|Eliezer|Éliézer/Eliezer|Eliezer|Элиэзер/Элиезер|Eliezer
קטורה|Keturah|Ketoura/Qetoura|Keturá/Cetura|Ктура/Кетура|Chetura/Keturà
נחור|Nahor|Nahor|Najor/Nahor|Нахор|Nahor/Nacor
מלכה|Milcah|Milca|Milcá|Милка|Milca
בתואל|Bethuel|Bethouel/Betouel|Betuel|Бетуэль/Бетуэл|Betuel
רבקה|Rebekah/Rebecca/Rivkah|Rébecca/Rébecca|Rebeca/Rivká|Ривка/Ревекка|Rebecca
עשו|Esau/Esav|Ésaü/Esaü|Esaú/Esav|Эсав/Исав|Esaù
יעקב|Jacob/Yaakov|Jacob/Yaakov|Jacob/Yaakov/Iaacov/Yaacov|Яаков/Иаков/Йааков|Giacobbe/Yaakov
לבן|Laban/Lavan|Laban|Labán/Laván|Лаван|Labano/Lavàn
לאה|Leah|Léa|Leá/Leah/Lía|Лея/Лия/Леа|Lea/Leà/Lia
רחל|Rachel|Rachel|Raquel/Rajel|Рахель/Рахиль|Rachele
בלהה|Bilhah|Bilha|Bilhá|Билха/Валла/Бильха|Bila/Bilhà
זלפה|Zilpah|Zilpa|Zilpá|Зилпа|Zilpa/Zilpà
ראובן|Reuben/Reuven|Ruben|Rubén/Reuvén|Реувен/Рувим|Ruben
שמעון|Simeon/Shimon|Siméon/Chimon|Simeón/Shimón|Шимон/Симеон/Шимеон|Simeone/Shimon
לוי|Levi/Levite|Lévi/Lévite/lévite|Leví/levita|Леви/Левий/левит|Levi/levita
יהודה|Judah/Yehudah/Yehuda|Juda|Judá/Yehudá|Йеуда/Иуда|Giuda
יששכר|Issachar|Issachar|Isacar/Isajar/Issajar|Иссахар|Issachar
זבולון|Zebulun/Zevulun|Zabulon|Zabulón/Zebulún|Звулун/Завулон|Zabulon/Zebulun
דן|Dan|Dan|||Dan
נפתלי|Naphtali/Naftali|Nephtali/Naphtali|Neftalí/Naftalí|Нафтали|Neftali/Naftali
גד|Gad|Gad|Gad|Гад|Gad
אשר|Asher|Aser/Acher|Aser/Asher|Ашер|Asher/Aser
יוסף|Joseph/Yosef|Joseph/Yossef|José/Yosef/Iosef|Йосеф/Иосиф|Giuseppe/Yosef
בנימין|Benjamin/Binyamin|Benjamin|Benjamín/Biniamín|Биньямин/Вениамин|Beniamino/Binjamìn
מנשה|Manasseh/Menashe/Menasheh|Manassé|Manasés/Menashé|Менаше/Манассия|Manasse
אפרים|Ephraim/Efraim|Éphraïm/Ephraïm|Efraín/Efraim|Эфраим/Ефрем/Эфрайим|Efraim
דינה|Dinah|Dina|Dina|Дина|Dina
תמר|Tamar|Tamar/Thamar|Tamar|Тамар/Фамарь|Tamar
פוטיפר|Potiphar|Putiphar/Potiphar|Potifar|Потифар|Potifar
פרעה|Pharaoh|Pharaon/pharaon|Faraón/faraón|Фараон/фараон|Faraone/faraone
עמרם|Amram|Amram|Amram|Амрам|Amram
יוכבד|Jochebed/Yocheved|Jocabed/Yokhéved/Yokheved|Iojebed/Yojéved/Yojeved/Iojéved|Йохевед|Iochebed/Yocheved/Jochèved
שפרה|Shiphrah/Shifra|Chifra/Shiphra|Shifrá/Sifrá|Шифра|Shifra/Sifra/Scifrà
פועה|Puah|Poua/Pouah|Puá|Пуа|Pua
בתיה|Bithiah/Batya|Bitya/Batya|Batia/Bitia|Батья/Битья|Bitia/Batya
משה|Moses/Moshe|Moïse/Moché|Moisés/Moshé|Моше/Моисей|Mosè
אהרן|Aaron/Aharon|Aaron/Aharon|Aarón/Aharón|Аарон/Аhарон|Aronne/Aaronne/Aharon
מרים|Miriam|Miriam/Miryam|Miriam|Мирьям/Мириам|Miriam/Maria/Mirjàm
צפורה|Zipporah/Tzipporah/Tzippora|Séphora/Cippora/Tsippora|Séfora/Tziporá/Zípora|Ципора/Циппора|Zippora/Sefora
יתרו|Jethro/Yitro|Jéthro|Jetro/Yitró/Itró|Итро|Ietro/Ithrò
רעואל|Reuel|Réouel/Reouel|Reuel|Реуэль|Reuel
גרשם|Gershom|Gerson/Guerchom/Gersom/Gershom|Guershom/Gershom/Gersón|Гершом|Ghershom/Gershom
בצלאל|Bezalel/Betzalel|Betsalel/Bezalel/Beçalel|Bezalel/Betzalel/Betzaleel|Бецалель|Bezalel/Bessalèl/Betzalel
נדב|Nadab/Nadav|Nadab|Nadab/Nadav|Надав|Nadav/Nadab
אביהוא|Abihu/Avihu|Abihou/Abihu|Abihú/Avihú|Авиу/Авиhу|Avihu/Abihu
איתמר|Ithamar/Itamar|Ithamar/Itamar|Itamar|Итамар|Itamar
פינחס|Phinehas/Pinchas|Pinhas/Phinéas|Pinjás/Finees|Пинхас|Pinchas/Fineas
קרח|Korah/Korach|Korah/Coré|Kóraj/Coré/Koraj|Корах|Korach/Qorach
בלעם|Balaam/Bilam/Bileam|Balaam/Bilam|Balaam/Bilam|Билам/Валаам/Билеам|Balaam/Bilam
בלק|Balak|Balak|Balak|Балак|Balak
יהושע|Joshua/Yehoshua|Josué/Yehoshoua|Josué/Yehoshúa/Iehoshúa|Йеошуа/Иисус Навин/Йехошуа|Giosuè/Yehoshua
כלב|Caleb/Kalev|Caleb|Caleb/Kalev|Калев|Caleb
עמלק|Amalek|Amalek/Amalec|Amalec/Amalek|Амалек|Amalek
רחב|Rahab/Rachav|Rahab|Rajab|Рахав|Rahab/Rachav
דבורה|Deborah/Devorah|Débora/Déborah|Débora/Devorá|Двора/Дебора/Девора|Debora/Devora
ברק|Barak|Barak/Barac|Barac/Barak|Барак|Barak
סיסרא|Sisera|Sisara/Sisera|Sísara/Sisra|Сисра/Сисера|Sisera/Sisara
יעל|Jael/Yael|Yaël/Jaël|Yael/Jael/Iaél|Яэль/Йаэль|Giaele/Yael
גדעון|Gideon|Gédéon|Gedeón/Guidón/Guideón|Гидон/Гедеон/Гидеон|Gedeone
שמשון|Samson/Shimshon|Samson|Sansón/Shimshón|Шимшон/Самсон|Sansone
נעמי|Naomi|Noémi/Naomi|Noemí/Naomí|Наоми/Ноами|Noemi/Naomi
רות|Ruth|Ruth|Rut/Ruth|Рут/Руфь|Rut/Ruth
בעז|Boaz|Booz/Boaz|Booz/Boaz|Боаз|Boaz/Booz
חנה|Hannah|Hanna/Anne/Hannah|Ana/Janá|Хана/Ханна|Anna/Channa
שמואל|Samuel/Shmuel|Samuel/Chmouel|Samuel/Shemuel/Shmuel|Шмуэль/Самуил/Шемуэль|Samuele/Shmuel
שאול|Saul/Shaul|Saül|Saúl/Shaúl|Шауль/Саул|Saul
יונתן|Jonathan/Yonatan|Jonathan|Jonatán/Yonatán/Iehonatán|Йонатан/Ионафан|Gionata
דוד|David|David|David|Давид|Davide/David
גלית|Goliath|Goliath|Goliat|Голиаф/Гольят|Golia
אביגיל|Abigail/Avigail|Abigaïl|Abigail/Avigail|Авигаиль|Abigail/Avigail
בת שבע|Bathsheba/Batsheva|Bethsabée|Betsabé/Batsheva/Bat Sheva|Батшева/Вирсавия/Бат-Шева|Betsabea/Batsheva
אוריה|Uriah|Urie|Urías/Uriá|Урия|Uria
אבשלום|Absalom/Avshalom|Absalon/Absalom|Absalón/Avshalom/Abshalom|Авшалом/Авессалом|Assalonne
שלמה|Solomon|Salomon|Salomón/Shelomó|Шломо/Соломон/Шеломо|Salomone/Shlomo
רחבעם|Rehoboam|Roboam|Roboam/Rejavam|Рехавам/Ровоам/Рехавеам|Roboamo
ירבעם|Jeroboam/Yeravam|Jéroboam|Jeroboam/Ierovam|Йеровам/Иеровоам/Йаровеам|Geroboamo
אחאב|Ahab/Achav|Achab|Ajab/Acab|Ахав|Acab/Achav
איזבל|Jezebel/Izevel|Jézabel|Jezabel|Изевель/Иезавель|Gezabele
עלי|Eli|Éli|Elí|Эли|Eli
אליהו|Elijah/Eliyahu|Élie/Elie|Elías/Eliyahu/Eliáhu|Элияу/Илия/Элийау|Elia/Eliyahu
חזקיהו|Hezekiah|Ézéchias/Ezéchias|Ezequías/Jizkiáhu/Jizkiá|Хизкияу/Езекия/Хизкийау/Хизкия|Ezechia
יאשיהו|Josiah|Josias|Josías/Ioshiáhu|Йошияу/Иосия/Йошийау|Giosia
צדקיהו|Zedekiah|Sédécias|Sedequías/Tzidkiáhu/Tzidkiá|Цидкияу/Седекия|Sedecia
סנחריב|Sennacherib|Sennachérib/Sanhérib|Senaquerib|Санхерив/Сеннахирим|Sennacherib
נבוכדנאצר|Nebuchadnezzar|Nabuchodonosor|Nabucodonosor|Невухаднецар/Навуходоносор|Nabucodonosor
ישעיהו|Isaiah/Yeshayahu|Isaïe|Isaías/Ieshaiáhu|Йешаяу/Исаия/Йешайау|Isaia
ירמיהו|Jeremiah/Yirmiyahu|Jérémie|Jeremías/Irmiáhu|Ирмияу/Иеремия|Geremia
יחזקאל|Ezekiel/Yechezkel|Ézéchiel/Ezéchiel|Ezequiel/Iejezkel|Йехезкель/Иезекииль|Ezechiele
הושע|Hosea|Osée|Oseas/Oshéa|Ошеа/Осия|Osea
עמוס|Amos|Amos|Amós|Амос|Amos
יונה|Jonah|Jonas|Jonás/Yoná/Ioná|Йона/Иона|Giona
מיכה|Micah|Michée|Miqueas/Mijá|Миха/Михей|Michea
איוב|Job|Job|Job/Iyov/Iov|Иов|Giobbe
אסתר|Esther|Esther|Ester|Эстер/Эсфирь|Ester
מרדכי|Mordecai/Mordechai|Mardochée/Mordekhaï|Mardoqueo/Mordejai|Мордехай|Mardocheo/Mordechai/Mordocheo
המן|Haman|Haman/Aman|Hamán/Haman|Аман|Haman/Aman
אחשורוש|Ahasuerus/Achashverosh/Achashveros|Assuérus|Asuero/Ajashverosh|Ахашверош|Assuero
ושתי|Vashti|Vasti/Vachti/Vasthi|Vasti/Vashti|Вашти|Vashti/Vasti
דניאל|Daniel|Daniel|Daniel|Даниэль/Даниил|Daniele
כורש|Cyrus|Cyrus|Ciro/Kóresh|Кореш/Кир|Ciro
בני ישראל|Israelites/Children of Israel/children of Israel/sons of Israel/people of Israel|Israélites/enfants d'Israël/fils d'Israël|israelitas/hijos de Israel|израильтяне/сыны Израиля/сыновья Израиля|israeliti/figli d'Israele/figli di Israele
ישראל|Israel|Israël|Israel|Израиль|Israele
ארץ ישראל|Land of Israel/land of Israel|terre d'Israël/Terre d'Israël/territoire d'Israël|Tierra de Israel/tierra de Israel|Земля Израиля/земля Израиля/Страна Израиля/страна Израиля|Terra d'Israele/terra d'Israele/Terra di Israele
מצרים|Egypt|Égypte/Egypte|Egipto|Египет/Египта/Египту/Египтом/Египте|Egitto
כנען|Canaan|Canaan|Canaán/Kenaan|Кнаан/Ханаан/Кенаан|Canaan/Cànaan
מדין|Midian|Midian/Madian|Midián/Madián|Мидьян/Мидиан|Midian/Madian
מואב|Moab|Moab|Moab/Moav|Моав|Moab
אדום|Edom|Édom/Edom|Edom|Эдом|Edom
גשן|Goshen|Goshen/Gessen/Gochen|Goshen/Gosen|Гошен|Goshen/Gosen
יאור|Nile|Nil|Nilo|Нил|Nilo
פיתום|Pithom|Pithom/Pitom|Pitom/Pitón|Питом|Pitom
רעמסס|Rameses/Raamses|Ramsès/Raamsès|Ramesés/Ramsés|Рамсес/Раамсес|Ramses/Raamses
ים סוף|Red Sea/Sea of Reeds/Reed Sea|mer Rouge/Mer Rouge/mer des Joncs/Mer des Joncs|Mar Rojo/mar Rojo/Mar de los Juncos/Mar de Juncos/mar de Juncos|Красное море/Тростниковое море|Mar Rosso/Mare dei Giunchi/Mar dei Giunchi
ירדן|Jordan|Jourdain|Jordán/Iardén|Иордан/Йорден/Ярден|Giordano
חורב|Horeb|Horeb|Horeb/Joreb|Хорев|Horeb/Oreb/Chorev
סיני|Sinai|Sinaï|Sinaí|Синай|Sinai
הר סיני|Mount Sinai|mont Sinaï/Mont Sinaï|monte Sinaí/Monte Sinaí|гора Синай/горе Синай/горы Синай/гору Синай/горой Синай|monte Sinai/Monte Sinai
ירושלים|Jerusalem|Jérusalem|Jerusalén/Ierushalaim|Иерусалим/Йерушалаим|Gerusalemme
מוריה|Moriah|Moriah/Moria|Moria/Moriá|Мориа/Мория|Moria/Morià
ציון|Zion|Sion|Sion/Sión/Tzión|Сион/Цион|Sion
חברון|Hebron|Hébron|Hebrón|Хеврон|Hebron/Chevron
בית לחם|Bethlehem|Bethléem/Béthléem|Belén/Bet Lejem|Бейт-Лехем/Вифлеем/Бет-Лехем|Betlemme
בית אל|Bethel/Beth-el|Béthel|Betel/Bet El|Бейт-Эль/Вефиль/Бет-Эль|Betel/Bet-El/Beth-El
שכם|Shechem|Sichem/Chekhem|Siquem/Shejem/Shjem|Шхем/Сихем/Шехем|Sichem/Shechem
באר שבע|Beer-sheba/Beersheba/Be'er Sheva|Bersabée/Beer-Sheva/Beer Sheva|Beerseba/Beer Sheva|Беэр-Шева|Beer-Sheva/Bersabea/Beer Sheva
סדום|Sodom|Sodome|Sodoma|Сдом/Содом/Седом|Sodoma
עמורה|Gomorrah|Gomorrhe|Gomorra/Amorá|Амора/Гоморра|Gomorra
גן עדן|Garden of Eden/garden of Eden|jardin d'Éden/jardin d'Eden/Jardin d'Éden|Jardín del Edén/jardín del Edén/jardín de Edén|Эденский сад/Эденского сада/Эденском саду|giardino dell'Eden/Giardino dell'Eden/giardino di Eden
מערת המכפלה|Cave of Machpelah/cave of Machpelah|caverne de Makhpéla/grotte de Makhpéla|cueva de Majpelá/Cueva de Majpelá|пещера Махпела|grotta di Machpelà/grotta di Macpela/grotta della Machpelà
יריחו|Jericho|Jéricho|Jericó|Йерихон/Иерихон|Gerico
שילה|Shiloh|Silo/Chilo|Shiló/Silo|Шило|Shilo/Silo
בבל|Babylon/Babylonia/Babel|Babylone/Babel|Babilonia/Babel|Вавилон|Babilonia/Babele
אשור|Assyria|Assyrie|Asiria/Ashur|Ассирия/Ашшур|Assiria
נינוה|Nineveh|Ninive|Nínive/Ninvé|Ниневия/Ниневе|Ninive
`;

/** Standing words that are written with a capital letter. */
export const TITLES = `
משכן|Tabernacle|Tabernacle|Tabernáculo|Скиния/Мишкан|Tabernacolo
אהל מועד|Tent of Meeting|Tente d'assignation/Tente de la Rencontre/tente d'assignation/Tente de rencontre|Tienda del Encuentro/Tienda de Reunión/Tienda de la Reunión|Шатер встречи/Шатёр встречи/Шатер собрания|Tenda del Convegno/Tenda della Radunanza/Tenda dell'Incontro
בית המקדש|Temple|Temple|Templo|Храм|Tempio
בית ראשון|First Temple|Premier Temple|Primer Templo|Первый Храм|Primo Tempio
בית שני|Second Temple|Second Temple/Deuxième Temple|Segundo Templo|Второй Храм|Secondo Tempio
ארון הברית|Ark of the Covenant|Arche d'alliance/Arche de l'alliance/arche d'alliance|Arca de la Alianza/Arca del Pacto|Ковчег Завета|Arca dell'Alleanza/Arca del Patto
שבת|Sabbath/Shabbat|Chabbat/Shabbat|Shabat/Shabbat|Шабат/Шаббат|Shabbat
פסח|Passover/Pesach|Pessa'h/Pessah/Pâque|Pésaj/Pesaj/Pascua|Песах|Pesach
סוכות|Feast of Booths/Sukkot|Soukkot/fête des Cabanes|Sucot/Sukot|Суккот|Sukkot
יום כיפור|Day of Atonement/Yom Kippur|Yom Kippour/jour des Expiations|Yom Kipur/Día de la Expiación|Йом-Кипур/Йом Кипур|Yom Kippur
משיח|Messiah/Mashiach|Messie/Machia'h|Mesías/Mashíaj|Машиах/Мессия|Messia/Mashiach
שכינה|Shekhinah/Shechinah/Divine Presence/divine presence|Chekhina/Présence divine/présence divine|Shejiná/Presencia divina/presencia divina/Presencia Divina|Шхина/Шехина/Божественное присутствие|Shekhinà/Shechinà/Presenza divina/presenza divina
רוח הקודש|Holy Spirit/holy spirit|esprit saint/Esprit saint|Espíritu Santo/espíritu santo/espíritu de santidad|Дух святости/дух святости|Spirito Santo/spirito santo/spirito di santità
עשרת הדברות|Ten Commandments|Dix Commandements/dix commandements|Diez Mandamientos|Десять заповедей|Dieci Comandamenti
לויים|Levites|Lévites/lévites|Levitas/levitas|Левиты/левиты|Leviti/leviti
שמע|Shema|Chema|Shemá|Шма|Shemà
מדרש אגדה|Midrash Aggadah|Midrash Aggada|Midrash Agadá|Мидраш Агада|Midrash Aggadà
לקח טוב|Midrash Lekach Tov/Lekach Tov|Midrash Lekah Tov/Lekach Tov|Midrash Lekaj Tov/Lekaj Tov/Lekach Tov|Леках Тов|Midrash Lekach Tov/Lekach Tov
שכל טוב|Midrash Sekhel Tov/Sekhel Tov|Midrash Sekhel Tov/Sekhel Tov|Midrash Sejel Tov/Sejel Tov/Sekhel Tov|Сехель Тов|Midrash Sekhel Tov/Sekhel Tov
ילקוט שמעוני|Yalkut Shimoni|Yalkout Chimoni/Yalkut Shimoni|Yalkut Shimoni|Ялкут Шимони|Yalkut Shimoni
ספר הישר|Sefer HaYashar|Séfer HaYashar/Sefer HaYashar|Sefer HaYashar|Сефер а-Яшар|Sefer HaYashar
בראשית רבה|Bereshit Rabbah/Genesis Rabbah|Béréchit Rabba/Bereshit Rabbah|Bereshit Rabá/Bereshit Rabbah|Берешит Раба|Bereshit Rabbà/Bereshit Rabbah
שמות רבה|Shemot Rabbah/Exodus Rabbah|Chemot Rabba/Shemot Rabbah|Shemot Rabá/Shemot Rabbah|Шмот Раба|Shemot Rabbà/Shemot Rabbah
תנחומא|Midrash Tanchuma/Tanchuma|Midrash Tanhouma/Tanhouma/Tanchuma|Midrash Tanjumá/Tanjumá/Tanchuma|Танхума|Midrash Tanchuma/Tanchuma
`;

/** Ordinary-looking words a teacher says in Hebrew. The Hebrew goes with the
 *  first one in a paragraph; after that a single word stays as it was. */
export const TERMS = `
כהן|priest|prêtre|sacerdote|коэн/священник|sacerdote
כהנים|priests|prêtres|sacerdotes|коэны/священники|sacerdoti
כהן גדול|high priest|grand prêtre|sumo sacerdote|первосвященник|sommo sacerdote
ברית|covenant|alliance|pacto|завет|patto
מזבח|altar|autel|altar|жертвенник|altare
עולה|burnt offering|holocauste|holocausto|всесожжение|olocausto
עולות|burnt offerings|holocaustes|holocaustos|всесожжения|olocausti
חטאת|sin offering|sacrifice expiatoire|ofrenda por el pecado|грехоочистительная жертва|sacrificio espiatorio
שלמים|peace offerings/well-being offerings/offerings of well-being|sacrifices de paix|ofrendas de paz|мирные жертвы|sacrifici di pace
קרבנות|sacrifices||||
נביא|prophet|prophète|profeta|пророк|profeta
נביאים|prophets|prophètes|profetas|пророки|profeti
נבואה|prophecy|prophétie|profecía|пророчество|profezia
מלאך|angel|ange|ángel|ангел|angelo
מלאכים|angels|anges|ángeles|ангелы|angeli
בכור|firstborn|premier-né/aîné|primogénito|первенец|primogenito
בכורה|birthright|droit d'aînesse|primogenitura|первородство|primogenitura
גאולה|redemption|rédemption|redención|избавление|redenzione
תשובה|repentance|repentir|arrepentimiento|раскаяние|pentimento
מצה|unleavened bread|pain azyme|pan ázimo/pan sin levadura|маца|pane azzimo
מעשר|tithe|dîme|diezmo|десятина|decima
נזיר|nazirite|nazir/naziréen|nazareo/nazir|назир|nazireo
יובל|jubilee|jubilé|jubileo|юбилей|giubileo
כרובים|cherubim|chérubins|querubines|херувимы/керувы|cherubini
מן|manna|manne|maná|манна|manna
קטורת|incense|encens|incienso|благовония|incenso
מילה|circumcision|circoncision|circuncisión|обрезание|circoncisione
מצוה|commandment|commandement|mandamiento/precepto|заповедь|comandamento/precetto
מצוות|commandments|commandements|mandamientos/preceptos|заповеди|comandamenti/precetti
עבודה זרה|idolatry|idolâtrie|idolatría|идолопоклонство|idolatria
קדושה|holiness|sainteté|santidad|святость|santità
פשט|plain sense/plain meaning/p'shat/peshat|sens simple/sens littéral|sentido simple/sentido literal/sentido llano|простой смысл|senso semplice/senso letterale
`;

const COLUMN = { en: 1, fr: 2, es: 3, ru: 4, it: 5 } as const;
export type NamedLang = keyof typeof COLUMN;

/** Russian names and nouns change their ending with their place in the
 *  sentence. These are the regular endings; a form that does not exist simply
 *  never comes up. Two-word names are listed as they are. */
export function russianForms(word: string): string[] {
  if (/\s|-/.test(word) || !/[а-яё]$/i.test(word)) return [word];
  const stem = word.slice(0, -1);
  const add = (base: string, ends: string) => ends.split(' ').map((end) => base + end);
  if (/а$/.test(word)) return [word, ...add(stem, 'ы и е у ой')];
  if (/ия$/.test(word)) return [word, ...add(stem, 'и ю ей')];
  if (/я$/.test(word)) return [word, ...add(stem, 'и е ю ей')];
  if (/[ьй]$/.test(word)) return [word, ...add(stem, 'я ю ем е')];
  if (/[оеиуыэ]$/.test(word)) return [word];
  return [word, ...add(word, 'а у ом е')];
}

export interface NameLine {
  he: string;
  local: Record<NamedLang, string[]>;
}

export function parseNames(table: string): NameLine[] {
  return table
    .trim()
    .split('\n')
    .map((line) => {
      const cells = line.split('|');
      const spellings = (lang: NamedLang) => (cells[COLUMN[lang]] ?? '').split('/').filter(Boolean);
      return {
        he: cells[0],
        local: {
          en: spellings('en'),
          fr: spellings('fr'),
          es: spellings('es'),
          ru: spellings('ru').flatMap(russianForms),
          it: spellings('it'),
        },
      };
    });
}

/** The list for one language, ready for the formatter. */
export function tanachItems(lang: ContentLang): ProseItem[] {
  if (lang === 'he') return [];
  return [NAMES, TITLES, TERMS].flatMap((table) =>
    parseNames(table).flatMap(({ he, local }) => {
      // A note in Spanish sometimes keeps the English spelling: "Zipporah". Short
      // ones are left out, since they are more likely to be a word there.
      const english =
        table === NAMES && lang !== 'en' && local[lang].length
          ? local.en.filter((w) => w.length >= 6 && !local[lang].includes(w))
          : [];
      const written = [...local[lang], ...english];
      const lower = new Set(written.filter((w) => !/^\p{Lu}/u.test(w)));
      return written.map((word): ProseItem => {
        // A phrase also listed without its capital ("cave of Machpelah") does
        // not need one.
        const anyCase = lower.has(word) || lower.has(word[0].toLowerCase() + word.slice(1));
        return { local: word, he, kind: anyCase ? 'term' : 'name', localOnly: true };
      });
    }),
  );
}
