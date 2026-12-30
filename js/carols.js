// Traditional carols whose words were all published before 1931. Chords are simple arrangements made for this app.
const c = (id, title, artist, key, body) => ({ id: 'carol-' + id, title, artist, key, body: body.trim() });

export const CAROLS = [
c('jingle-bells', 'Jingle Bells', 'James Pierpont, 1857', 'G', `
[Verse 1]
[G]Dashing through the snow in a one-horse open [C]sleigh
[Am]O'er the fields we [D]go, [D7]laughing all the [G]way
[G]Bells on bobtail ring, making spirits [C]bright
What [Am]fun it is to [D]ride and sing a [D7]sleighing song to[G]night, oh

[Chorus]
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [A7]one-horse open [D7]sleigh, hey
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [D7]one-horse open [G]sleigh

[Verse 2]
A [G]day or two ago I thought I'd take a [C]ride
And [Am]soon Miss Fanny [D]Bright was [D7]seated by my [G]side
The [G]horse was lean and lank, misfortune seemed his [C]lot
He [Am]got into a [D]drifted bank and [D7]we, we got up[G]sot, oh

[Chorus]
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [A7]one-horse open [D7]sleigh, hey
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [D7]one-horse open [G]sleigh`),

c('silent-night', 'Silent Night', 'Mohr and Gruber, English 1859', 'G', `
[Verse 1]
[G]Silent night, holy night
[D7]All is calm, [G]all is bright
[C]Round yon virgin [G]mother and child
[C]Holy infant so [G]tender and mild
[D7]Sleep in heavenly [G]peace[Em]
[G]Sleep in [D7]heavenly [G]peace

[Verse 2]
[G]Silent night, holy night
[D7]Shepherds quake [G]at the sight
[C]Glories stream from [G]heaven afar
[C]Heavenly hosts sing [G]alleluia
[D7]Christ the Saviour is [G]born[Em]
[G]Christ the [D7]Saviour is [G]born

[Verse 3]
[G]Silent night, holy night
[D7]Son of God, [G]love's pure light
[C]Radiant beams from [G]thy holy face
[C]With the dawn of re[G]deeming grace
[D7]Jesus, Lord, at thy [G]birth[Em]
[G]Jesus, [D7]Lord, at thy [G]birth`),

c('deck-the-halls', 'Deck the Halls', 'Traditional Welsh', 'G', `
[Verse 1]
[G]Deck the halls with boughs of holly
[D]Fa la la la [G]la, la [D]la la [G]la
[G]'Tis the season to be jolly
[D]Fa la la la [G]la, la [D]la la [G]la
[D]Don we now our [G]gay apparel
[G]Fa la la, [A]fa la la, [D]la la la
[G]Troll the ancient Yuletide carol
[C]Fa la la la [G]la, la [D]la la [G]la

[Verse 2]
[G]See the blazing Yule before us
[D]Fa la la la [G]la, la [D]la la [G]la
[G]Strike the harp and join the chorus
[D]Fa la la la [G]la, la [D]la la [G]la
[D]Follow me in [G]merry measure
[G]Fa la la, [A]fa la la, [D]la la la
[G]While I tell of Yuletide treasure
[C]Fa la la la [G]la, la [D]la la [G]la

[Verse 3]
[G]Fast away the old year passes
[D]Fa la la la [G]la, la [D]la la [G]la
[G]Hail the new, ye lads and lasses
[D]Fa la la la [G]la, la [D]la la [G]la
[D]Sing we joyous [G]all together
[G]Fa la la, [A]fa la la, [D]la la la
[G]Heedless of the wind and weather
[C]Fa la la la [G]la, la [D]la la [G]la`),

c('joy-to-the-world', 'Joy to the World', 'Isaac Watts, 1719', 'D', `
[Verse 1]
[D]Joy to the world, the [A]Lord is [D]come
Let [G]earth re[A]ceive her [D]King
Let [D]every heart prepare him room
And [D]heaven and nature sing
And [A]heaven and nature sing
And [D]heaven, and [G]hea[D]ven and [A]nature [D]sing

[Verse 2]
[D]Joy to the earth, the [A]Saviour [D]reigns
Let [G]men their [A]songs em[D]ploy
While [D]fields and floods, rocks, hills and plains
Re[D]peat the sounding joy
Re[A]peat the sounding joy
Re[D]peat, re[G]peat [D]the [A]sounding [D]joy

[Verse 3]
[D]He rules the world with [A]truth and [D]grace
And [G]makes the [A]nations [D]prove
The [D]glories of his righteousness
And [D]wonders of his love
And [A]wonders of his love
And [D]wonders, [G]won[D]ders [A]of his [D]love`),

c('o-come-all-ye-faithful', 'O Come, All Ye Faithful', 'Wade, English by Oakeley', 'G', `
[Verse 1]
O [G]come, all ye [D]faithful, [G]joyful [C]and tri[G]umph[D]ant
O [Em]come ye, o [A]come [D]ye to [A]Bethle[D]hem
[G]Come and be[C]hold [G]him, [D]born the King of [G]angels

[Chorus]
O [G]come, let us a[D]dore [G]him
O [G]come, let us a[D]dore [G]him
O [C]come, let us a[G]dore [D]him
[C]Christ [D]the [G]Lord

[Verse 2]
[G]Sing, choirs of [D]angels, [G]sing in [C]exul[G]ta[D]tion
[Em]Sing, all ye [A]citi[D]zens of [A]heaven a[D]bove
[G]Glory to [C]God, [G]all [D]glory in the [G]highest

[Chorus]
O [G]come, let us a[D]dore [G]him
O [G]come, let us a[D]dore [G]him
O [C]come, let us a[G]dore [D]him
[C]Christ [D]the [G]Lord`),

c('first-noel', 'The First Noel', 'Traditional English', 'D', `
[Verse 1]
The [D]first No[A]el the [G]angel did [D]say
Was to [G]certain poor [D]shepherds in [A]fields as they [D]lay
In [D]fields where [A]they lay [G]keeping their [D]sheep
On a [G]cold winter's [D]night that [A]was so [D]deep

[Chorus]
No[D]el, No[A]el, No[G]el, No[D]el
[G]Born is the [D]King of [A]Isra[D]el

[Verse 2]
They [D]looked [A]up and [G]saw a [D]star
[G]Shining in the [D]east be[A]yond them [D]far
And [D]to the [A]earth it [G]gave great [D]light
And [G]so it con[D]tinued both [A]day and [D]night

[Chorus]
No[D]el, No[A]el, No[G]el, No[D]el
[G]Born is the [D]King of [A]Isra[D]el`),

c('hark-the-herald', 'Hark! The Herald Angels Sing', 'Charles Wesley and Mendelssohn', 'G', `
[Verse 1]
[G]Hark! The herald [D]angels sing
[G]Glory [C]to the [G]new[D]born [G]King
[G]Peace on earth and mercy [A7]mild
[D]God and sinners [A7]recon[D]ciled
[G]Joyful, all ye nations, [D]rise
[G]Join the triumph of the [D]skies
[C]With the angelic [E7]host pro[Am]claim
[D]Christ is [G]born in [D]Bethle[G]hem
[C]Hark! The herald [E7]angels [Am]sing
[D]Glory [G]to the [D]newborn [G]King

[Verse 2]
[G]Hail the heaven-born [D]Prince of Peace
[G]Hail the [C]Sun of [G]Right[D]eous[G]ness
[G]Light and life to all he [A7]brings
[D]Risen with healing [A7]in his [D]wings
[G]Mild he lays his glory [D]by
[G]Born that man no more may [D]die
[C]Born to raise the [E7]sons of [Am]earth
[D]Born to [G]give them [D]second [G]birth
[C]Hark! The herald [E7]angels [Am]sing
[D]Glory [G]to the [D]newborn [G]King`),

c('god-rest-ye', 'God Rest Ye Merry, Gentlemen', 'Traditional English', 'Em', `
[Verse 1]
God [Em]rest ye merry, gentlemen, let [C]nothing you dis[B7]may
Re[Em]member Christ our Saviour was [C]born on Christmas [B7]Day
To [Am]save us all from [G]Satan's power when [Em]we were gone a[D]stray

[Chorus]
O [G]tidings of [B7]comfort and [Em]joy, comfort and [D]joy
O [G]tidings of [B7]comfort and [Em]joy

[Verse 2]
From [Em]God our heavenly Father a [C]blessed angel [B7]came
And [Em]unto certain shepherds brought [C]tidings of the [B7]same
How [Am]that in Bethle[G]hem was born the [Em]Son of God by [D]name

[Chorus]
O [G]tidings of [B7]comfort and [Em]joy, comfort and [D]joy
O [G]tidings of [B7]comfort and [Em]joy`),

c('o-holy-night', 'O Holy Night', 'Adolphe Adam, English 1855', 'C', `
[Verse 1]
O [C]holy night, the [F]stars are brightly [C]shining
It is the night of the [G]dear Saviour's [C]birth
[C]Long lay the world in [F]sin and error [C]pining
Till he ap[Em]peared and the [B7]soul felt its [Em]worth

A [G]thrill of hope, the [C]weary world rejoices
For [G]yonder breaks a [C]new and glorious morn

[Chorus]
[Am]Fall on your [Em]knees, O [Dm]hear the angel [Am]voices
O [C]night di[G]vine, O [C]night when [F]Christ was [C]born
O [G]night divine, O [C]night, O [G]night di[C]vine

[Verse 2]
[C]Truly he taught us to [F]love one a[C]nother
His law is love and his [G]gospel is [C]peace
[C]Chains shall he break, for the [F]slave is our [C]brother
And in his [Em]name all op[B7]pression shall [Em]cease

Sweet [G]hymns of joy in [C]grateful chorus raise we
Let [G]all within us [C]praise his holy name

[Chorus]
[Am]Christ is the [Em]Lord, O [Dm]praise his name for[Am]ever
His [C]power and [G]glory [C]ever[F]more pro[C]claim
His [G]power and glory [C]ever[G]more pro[C]claim`),

c('away-in-a-manger', 'Away in a Manger', 'Traditional American, 1880s', 'G', `
[Verse 1]
A[G]way in a manger, no [C]crib for a [G]bed
The [D]little Lord Jesus laid [G]down his sweet head
The [G]stars in the bright sky looked [C]down where he [G]lay
The [D]little Lord [G]Jesus a[Am]sleep [D]on the [G]hay

[Verse 2]
The [G]cattle are lowing, the [C]baby a[G]wakes
But [D]little Lord Jesus, no [G]crying he makes
I [G]love thee, Lord Jesus, look [C]down from the [G]sky
And [D]stay by my [G]side until [Am]morn[D]ing is [G]nigh

[Verse 3]
Be [G]near me, Lord Jesus, I [C]ask thee to [G]stay
Close [D]by me forever and [G]love me, I pray
Bless [G]all the dear children in [C]thy tender [G]care
And [D]take us to [G]heaven to [Am]live [D]with thee [G]there`),

c('what-child-is-this', 'What Child Is This?', 'William Dix, 1865 (Greensleeves)', 'Em', `
[Verse 1]
What [Em]child is [G]this who, [D]laid to [Bm]rest
On [Em]Mary's [C]lap is [B7]sleeping
Whom [Em]angels [G]greet with [D]anthems [Bm]sweet
While [Em]shepherds [B7]watch are [Em]keeping

[Chorus]
[G]This, this is [D]Christ the [Bm]King
Whom [Em]shepherds [C]guard and [B7]angels sing
[G]Haste, haste to [D]bring him [Bm]laud
The [Em]babe, the [B7]son of [Em]Mary

[Verse 2]
So [Em]bring him [G]incense, [D]gold and [Bm]myrrh
Come, [Em]peasant, [C]king, to [B7]own him
The [Em]King of [G]kings sal[D]vation [Bm]brings
Let [Em]loving [B7]hearts en[Em]throne him

[Chorus]
[G]Raise, raise the [D]song on [Bm]high
The [Em]virgin [C]sings her [B7]lullaby
[G]Joy, joy, for [D]Christ is [Bm]born
The [Em]babe, the [B7]son of [Em]Mary`),

c('we-three-kings', 'We Three Kings', 'John Henry Hopkins Jr., 1857', 'Em', `
[Verse 1]
[Em]We three kings of [B7]Orient [Em]are
[Em]Bearing gifts we [B7]traverse a[Em]far
[Em]Field and [D]fountain, [G]moor and mountain
[Am]Following [B7]yonder [Em]star

[Chorus]
[D]O [G]star of wonder, [C]star of [G]night
[G]Star with royal [C]beauty [G]bright
[Em]Westward [D]leading, [C]still pro[D]ceeding
[G]Guide us to thy [C]perfect [G]light

[Verse 2]
[Em]Born a king on [B7]Bethlehem's [Em]plain
[Em]Gold I bring to [B7]crown him a[Em]gain
[Em]King for[D]ever, [G]ceasing never
[Am]Over us [B7]all to [Em]reign

[Chorus]
[D]O [G]star of wonder, [C]star of [G]night
[G]Star with royal [C]beauty [G]bright
[Em]Westward [D]leading, [C]still pro[D]ceeding
[G]Guide us to thy [C]perfect [G]light`),

c('angels-we-have-heard', 'Angels We Have Heard on High', 'Traditional French, English by Chadwick', 'G', `
[Verse 1]
[G]Angels we have [D]heard on [G]high
[G]Sweetly singing [D]o'er the [G]plains
[G]And the mountains [D]in re[G]ply
[G]Echoing their [D]joyous [G]strains

[Chorus]
[G]Glo-[Am]o-[D]o-[G]o-[C]o-[D]ria
[G]In ex[D]celsis [G]De[C]o[D]
[G]Glo-[Am]o-[D]o-[G]o-[C]o-[D]ria
[G]In ex[D]celsis De[G]o

[Verse 2]
[G]Shepherds, why this [D]jubi[G]lee?
[G]Why your joyous [D]strains pro[G]long?
[G]What the gladsome [D]tidings [G]be
[G]Which inspire your [D]heavenly [G]song?

[Chorus]
[G]Glo-[Am]o-[D]o-[G]o-[C]o-[D]ria
[G]In ex[D]celsis [G]De[C]o[D]
[G]Glo-[Am]o-[D]o-[G]o-[C]o-[D]ria
[G]In ex[D]celsis De[G]o`),

c('up-on-the-housetop', 'Up on the Housetop', 'Benjamin Hanby, 1864', 'G', `
[Verse 1]
[G]Up on the housetop reindeer pause
[C]Out jumps [G]good old [D]Santa Claus
[G]Down through the chimney with lots of toys
[C]All for the [G]little ones' [D]Christmas [G]joys

[Chorus]
[C]Ho, ho, ho, [G]who wouldn't go
[D]Ho, ho, ho, [G]who wouldn't go
[G]Up on the housetop, [C]click, click, click
[G]Down through the [D]chimney with good Saint [G]Nick

[Verse 2]
[G]First comes the stocking of little Nell
[C]Oh, dear [G]Santa, [D]fill it well
[G]Give her a dolly that laughs and cries
[C]One that will [G]open and [D]shut her [G]eyes

[Chorus]
[C]Ho, ho, ho, [G]who wouldn't go
[D]Ho, ho, ho, [G]who wouldn't go
[G]Up on the housetop, [C]click, click, click
[G]Down through the [D]chimney with good Saint [G]Nick`)
];
