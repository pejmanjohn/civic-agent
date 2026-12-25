/** Names of places that are also ordinary words, such as Agenda, Kansas. "What is on the agenda" isn't about Kansas, so
    one of these is a place only when the sentence uses it as one. Made from the names in registry/ and a list of English
    words. A name that isn't here is always taken as a name. */
export const ordinary = new Set(
  `abbot accident acton admire advance agar agency agenda akeley alabaster alameda alamo alba albee allgood
alliance alligator alma almond alpha alpine alto amarillo amber ambler ambrose amenia amidon amity amoret
anchor anchorage angelica angels anna annona antelope antimony antler antlers apache apex arcade arcanum
archer arena argo argos armada arriba arrowsmith arroyo artesian aspen assumption atchison atlantic auburn
aurelia aurora ava avera babbitt badger bailey baker ball bally baneberry bangs banks banner banning bantam
baring barker barling barlow barnard barney barry barton basalt basin bath battlefield bauxite baxter bay
bayard beach beacon beals beaver becker becket bee belcher bell belle bellflower bells bellwood belt belton
belvedere bena bend benedict benjamin bennet berger berlin berne berry bertram bessemer bethel between
biggers biggs billings birchwood bishop bison black blackfoot blackwater blades blain blair blanca blanco
bland blanket bliss bloomer blossom bluejacket bluff bluffs blunt boardman bock bode bogard bogart bogue
bolivar bolivia bonanza booker boston boulder bountiful bourbon bow bowbells bowers bowie bowlegs bowler
bowman branch bray brazil brent brewer brewster bridger brier brigantine brilliant broadway brock brocket
bromide brook brooklet brooks brookside browning browns bruin brunswick brush buckeye buckhorn buda buffalo
buhl buncombe bunker bunkie bunnell burbank burden burke burnet burns burnside burr burt burton bush butler
butte butternut cabot cache calabash calais calamus calumet calypso camilla camillus campo campus candor
canon canton canyon capitan caraway carbon carbonado carefree caribou carl carlin carmine carnation carney
carpenter carrier carter carver cascade casco cash cashmere castle castor cathedral catlin causey cavalier
cavendish cedar celeste cement centennial center central centuria century ceres challis chalmers chamberlain
chambers chamois champ champaign chancellor chandler chapin chapman chase cherry chester chesterfield
chickasaw chico china chino chunky circle cisco citronelle clarendon clarion clark clarks clay clements
clever cleves climax clint clive closter clover coats cobalt coburg cocoa coin coker cole collins colon
colony colp colt combine comer comfrey commerce concord concrete confluence conger congress continental
converse convoy cook cool cooper cooter cope coquille corder corinne corn corning corona cortez cosmopolis
cosmos cotter cottonwood council countryside cove coward cowles cowpens coy crandall crane creekside
crescent cresson crestline crocker crook crooks cross crouch crowder croydon crump crystal culebra culver
curlew cutler cygnet cylinder cypress cyrus daisy dale dalton darby dasher dauphin davenport davy deadwood
deal dean dearborn deary decker deepwater deerwood defiance deforest delight dell delta dendron dent deport
deposit derby derma derry dexter diagonal diamond dibble dickens dickey dike dinosaur dish dobson dodge
domino donna doon dorado dover downs drain drake draper dresser drew driftwood duck dudley dumas dunes
dunstable durant dyer eagle earl early earth eastland echo eclectic economy ecru elaine eland elkhorn
embarrass emery eminence emma emmet empire emporia emporium encampment encinal endeavor energy enigma ensign
enterprise equality eros esperance ethel etna eureka everglades evergreen excel excelsior export fairwater
fairway faith falcon falconer farina farmer fate felicity ferris fertile fidelity fife filer finger
firestone firth fisher fishers flagstaff flasher flatwoods fletcher flint floodwood flora florence flushing
ford foreman forest forks fortescue fossil foster fountain fourche fowler franklin freeborn freedom freehold
freeman freer fresno friend friendly friendship frontier frost frostproof funk gage gaines galena galt
gambier garden garibaldi garland garner garnett garrison gas gasconade gate gates gateway gay gem geneva
gentry gibbon gilbert gilberts gill glade glen globe glover goddard goff golden goldsmith golf gooding
goodman goodyear gore gosport grace graham grainfield granada granger granite granjeno grano grant grants
grapevine gratis gravity gray grayling green greenback greenbrier greenwood griffin grimes groom gross grove
groves grundy guernsey guildhall gully gunter guy gypsum hackberry haines hale halfway halls halma hamel
hamlet hanna happy hardy harman harmony harper hart haslet hastings hatch havelock haven hawthorn hayfield
haymarket hayward hazard hazel hazelwood hazen headland heath hector helix helper hemlock henry hermitage
hickory hidalgo hideaway highland highlands hill hillman hills hillside hilltop holden holly holt homecroft
homeland homer homestead hominy hondo honor hooker hooks hooper hoople hope horseheads house hoven howe hull
humble hundred hunker hurley hurlock huron hurricane hurst hurt hustler hydro ideal impact imperial
independence index industry ingleside interior inwood iota irene ironwood island isle iva ivins jackman
jacobus jane jasper jay jellico jenkins jersey jet joiner jolly jordan joy jud junction juniata junior
justice kamas kappa kell kemp kenner kensington kent kersey keystone kidder kiel killdeer killeen killingly
kim kindred king kingfisher kingwood kinsman kirkman kismet kite kremlin kulm kyle lacrosse lafayette lake
lakeland lakeside lambert lander landfall lane lansdowne lapel largo larkspur latah latrobe laura laurel
lawn lead leadwood leal learned lee leeds lehr leighton levant lewis liberal liberty licking lignite
limestone linden linn linwood lisle llano loa loco locust lodge lodgepole loma lombard lomita loris lovelock
loving loyal lucerne luck lucky ludden luke lumpkin lupus lusk lynch magazine magness magnet magnolia maiden
maize mallard mammoth man manila manilla manito manly manning manor manter mantua many manzanita marathon
marble marblehead marceline marengo marina marine mark marks marlin marseilles mart martin mason matador
maud maxwell may mead meadow meadowlands media medley mentor mercer meridian mesa mesic mesilla mesquite
meta metaline metropolis micro midland midway miles miller mills millstone milner milo miner mineral minot
minster mission mobile modena mogadore moline mona monument moody moorland mora moraine morgan moro morocco
morris morrow morse motley mott mound mounds mountain mountainside muddy muir mulberry mulga murphy mustang
mutual myrtle mystic napa napoleon narrows nash nectar needham needles neeses nelson newmarket newton niota
nitro noble noel noma nome noonday normal north northwest novelty novice oak oakwood oblong oceanside odum
olivet olla olpe omega omer onward onycha oolitic opal orange orchard orchid orient oriental orleans oronoco
outlook overland overly oxbow pace pacific page paint painter palatine palisade palisades palmer palmetto
palmyra panama pandora panhandle panton parachute paradise paragon paramount parchment paris parish park
parker parkin parks parkway parma parsons partridge patriot patten pawnee pax peak pearl peck peculiar
peever pekin pelican pembina peninsula perkins perry petal petersham philomath phoenix picayune pickering
piedmont pierce pigeon pilger pillager pillow pineland pink pinole pioneer pipestone pitman plain plains
plantation platea platinum plaza plover plum plummer point polk pollard pollock polo pomfret ponce ponder
pooler pope poplar portage portal porter portia post potlatch potter pound powers prentice presidio price
primrose pringle proctor prospect prosper prosperity protection providence pueblo purdy quebradillas quinton
radium railroad rake ranger ransom rattan ray rea reading rector redbird redding redwood reed reeder reeds
reedy reese reeves reform regal regent register reliance republic resaca reserve retreat revere rhine rice
riddle ridgeway rifle riley rincon rio riverbank riverside rives roanoke robbins robins rockaway rockwood
rocky rodman rodney roe rogers rondo roper rosebud rosebush roselle ross rosser rotan roundup rowan royal
ruby rudd rufus rule rumney rusk ruskin russia ruth rutherford ryder rye sabina saco salina salinas saline
salix salmon samson sanctuary sand sanders sandstone sandwich sandy sanger savage savanna savoy sawmills
sawyer scandia schneider schoolcraft scotia scurry seaboard seaman seaside secretary section sedan selah
sellers seminary sentinel severance severy shafter shamrock shaw shellman shelly shepherd shiner shipman
shoals sholes shorter sikes silex silo silt siren sisters slater slaughter slaughters sledge slick slinger
sloan smithers snead sneads snook snowflake soldier solen solon somers somerset sophia sorrento soso
spalding spangle sparks spearfish spearman speculator speed speedway speers spencer spiceland spicer spiro
spooner spray springer spur stagecoach stallings stamps standard standish stanhope staples star stark starks
steen stella stem sterling steward stites stonewall stonewood stout stover stow strang strawberry strong
stroud strum sturgeon sublimity success sully sulphur sultan summit sumner sumpter sun sunburst sundown
sunflower sunray sunrise sunset superior surprise surrey swan sweeny sweetwater swink swisher sycamore sylva
sylvester tabor taconite taft talent tamarack tangent tappen tea telford teller telluride temple terral
terry thatcher thorp thrall thunderbolt tiburon tiffin tiger tightwad tinsman tivoli toco tomahawk tombstone
tony tool tower towner trail trainer trinity tripoli tropic troy tuckahoe tucker tulare tupelo turkey turner
turney tuxedo twilight twin tye tyro tyrone udell uncertain underhill underwood union unity universal upland
vail vale valentine valley van varna vera verdigris vermilion vernal vesper victor victory vidette viking
vilas vina vincent vineland vineyard viola virgin vista volant wade wagoner wahoo wainwright wakonda wales
walker wall waller walls walnut walsh walters wampum war ward warden ware warner warren warrens warrior
warsaw waterman waterproof watts weatherly weaver webber webster weed weir welcome weld wellington wellman
wells welsh west westerly western westland wheatland wheeler wheeling wheelwright white whiteface whitefish
whiteside whitewood whiting whitten widener wilder willey willow willows winder windfall wing winger wink
winkelman winner winter winters wise wolverine wood woodbine woodcock woodland woodman woodruff woodside
woodward woolsey woolstock worcester worth wren wrens wright xenia yale yampa yelm yeoman yoe york zillah
zinc`.split(/\s+/),
);
