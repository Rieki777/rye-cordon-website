/*
 * The books' own text. Edit it here, then run node scripts/make-pdfs.mjs: it lays out the PDFs people keep from these words
 * (Volume I has them, in both its editions).
 *
 * A paragraph is plain words, with three marks: [words](address) is a link, "---" alone is a pause between two scenes, and
 * "> " opens a saying at the front of a book. The lines that are headings are named in lib/bookPages.ts (HEADINGS).
 */

/** What people may do with the books, in Rye's own plain words. The pages, the PDFs and the server all say it from here. */
export const TERMS = "Free to read and to share. Please don't sell it or change it.";

export interface BookSpread {
  id: string;
  title: string;
  /** the time of day it plays at, as "0600". It sets the light on the page; only a time that stands in the title is shown */
  hour: string | null;
  image: string | null;
  paragraphs: string[];
}

export interface BookEdition {
  slug: string;
  volume: string;
  title: string;
  subtitle: string;
  description: string;
  cover: string;
  status: "published" | "withheld";
  withheldNote?: string;
  spreads: BookSpread[];
  wordCount: number;
}

export const editions: BookEdition[] = [
  {
    "slug": "neighborgood",
    "volume": "Volume I",
    "title": "A Day in the Life of a ReGen NeighborGood",
    "subtitle": "The complete edition",
    "description": "One full day inside a village designed for life, from the first birdsong to the wolves answering the fire. The whole world in Rye's own words.",
    "cover": "/images/book/v1-cover-neighborgood.webp",
    "status": "published",
    "spreads": [
      {
        "id": "spread-1",
        "title": "A Day in the Life of a ReGen NeighborGood",
        "hour": null,
        "image": "/images/book/v1-cover-neighborgood.webp",
        "paragraphs": [
          "Written by Rieki Cordon.",
          "One full day, sunrise to fire, in a world that works."
        ]
      },
      {
        "id": "spread-2",
        "title": "Prelude",
        "hour": null,
        "image": "/images/book/v1-01-prelude.webp",
        "paragraphs": [
          "Peace had settled over the world seven years ago. Ever since the event, when our global network of federated and sovereign Bioregions began supplying the majority of the world's food, any country wishing to wage war found itself cut off, denied the necessary resources by a federation dedicated to Earthly Peace.",
          "As I sat down to write, I noticed a slight tension coiled in my neck and shoulders. I drew a deep, slow breath in through my nose, filled my lungs completely, and let it all go with a soft, audible sigh. The stress melted out of my body. Let that breath be an invitation to you, dear reader, to relax, because in this future we really are relaxed most of the time.",
          "This scene follows a day in the life of a 33-year-old male inhabitant of the Katuah Bioregion (covering the territory once known as North and South Carolina, Tennessee, and Virginia). • Father of a male toddler. • Husband to a 32-year-old female. • ‘Neighbor’ of Ember Glen NeighborGood, a community of 130 human families (capping at 144) living among countless microbial, plant, and animal families.",
          "*This story is open-source and part of an ongoing ‘Quest’ series to bring these scenes, and many more, into our realities. The Quest invites you to write your own POV of a ‘Day in the Life’ as we co-create our book of Regenerative Civilizations, dreaming up and building the more beautiful worlds our hearts know are possible.",
          "*A NeighborGood is a group of families who co-steward land with the more-than-human world for the benefit of all life. Simply put, it works like a democratic, transparent homeowners association devoted to regenerating the neighborhood and all its inhabitants.",
          "*Our Bioregional economy is the coordination of these NeighborGoods, eco-villages, farms, co-ops, and purpose-driven companies within a geographical boundary into a circular economy designed to heal the Earth. We are the healthy cells within Earth’s organs, and our role is to restore the ecosystems we inhabit: making the water drinkable, filling the air with life, and bringing back keystone species like the beaver, the landscape's natural architect.",
          "The 11th day of the 8th lunar cycle in the 13th year after the \"event\" (the catalyst for change).",
          "Some catalyst options include:",
          "1. The Land Stewardship Act: A country passed a monumental act, granting irrevocable stewardship of two hectares of land to every married couple, or one hectare for every single person, in exchange for a plan to heal the land and meet their family’s needs. 2. The Food System Collapse: The global food system failed, forcing local communities to organize for food sovereignty or starve, which led local governments to redistribute land to families for growing food. 3. A group of 5-150 families \"crowd pooled\" the resources they needed to start a NeighborGood. They didn't wait for a crisis or a miracle. They were simply fortunate enough to have the resources they needed. [Example here (tools we've built to help communities do exactly this!)](https://youtu.be/jxKR-WneJp0) 4. Reader's choice!"
        ]
      },
      {
        "id": "spread-3",
        "title": "0600: Wake Up!",
        "hour": "0600",
        "image": "/images/book/v1-02-wake-up.webp",
        "paragraphs": [
          "The soft symphony of songbirds, cicadas, and a million other lives called me into the waking world.",
          "These days, I hesitate to call it 'waking up.' For the last few years, my nights have been so vivid, lucid, and rich with experience that calling it 'sleep' feels wrong. I spend more consciousness in the dream world than I do here, often living a week's worth of experiences in a single night, more than I can contemplate in the whole of the following day. This shift has been the greatest change in my experience of reality. So I always spend my first moments of transition quietly contemplating the dreams and lessons of the night.",
          "After allowing the wisdom of my dreams to integrate, I turned to my wife. She was still sleeping. I traced the soft curves of her eyelids, appreciating the gentle features of her face that I often miss when we are both awake. Then I let my gaze soften until I could see her subtle body, a soft glow rising from her skin.",
          "Our subtle body is a mini-atmosphere created by us and all the organisms living on and as us. Like the Earth has a magnetic field and a living atmosphere, so do we. Many humans in the Before Times (the eras before the Event) lacked this glow. They had been indoctrinated into a war against the microbiome and had forgotten how deeply mammals depend on the fungal and bacterial kingdoms. They killed microbial life with toxic soaps, sprays, lotions, and chlorinated water, covering and filling their bodies with ingredients toxic to life.",
          "Lying there, staring at my beautiful wife, I contemplated the sheer magnitude of microbiology: these millions upon billions of constantly evolving species that have existed on Earth for eons. What wisdom do they still hold? How might I connect with them further? Perhaps humans are simply massive, diverse cities for microbiology, one of their most complex evolved creations yet. Or maybe they were specifically created to support us, to help us connect with ourselves and the rest of life. I pondered which perspective felt most true. Until recently, we were at war with the very organisms that give us life and sustain us today. I lay there, filled with quiet gratitude that our home and garden were full of this life, and that my family was thriving.",
          "As I lay appreciating this feeling of being enough, being whole, and being held, my wife's eyes fluttered open. Our eyes met, and we connected, gently recognizing each other. We love starting our transition with eye gazing; it grounds us in each other, and it is a magical time, as we are still carrying the consciousness of the dream world.",
          "Before either of us could speak, we heard a small grunt and looked down to find our son curled up next to us. He is a year and a half old, a toddler we are still honored to share a bed with. My heart skipped a beat, then slipped into a new, slower, deeper rhythm. As I stared at him, my body let out a massive, involuntary sigh, and a sense of deep relaxation washed over me, as if every cell in my body was individually wrapped in a warm hug. My dreams had been intense last night, and this sigh grounded me for the day. I lay in bed with a full heart, watching him continue to rest.",
          "My mind went briefly to the last time I woke to an alarm clock. It was for an early morning flight on a dirigible route to what was once New Zealand. Another NeighborGood there is part of our 'Regenerative Global Civilization,' and I can trade homes and use the tokens I’ve earned here over there. I shuddered, recalling my younger years when those jarring devices were a normal transition tool.",
          "I looked back up and caught my wife's gaze. \"Hello, love! How were the dreams?\"",
          "She shuddered and let out a huge, exasperated breath. \"Last night was a big one. Wow... Okay, where to begin... I went and visited my teacher again at the palace in the clouds. It was so vivid. I could ask her any question, and she answered right away, and every answer made so much sense. I was trying hard to think of my last question, and that's when I woke up!\"",
          "\"Wow! What questions did she answer before you woke up? Do you remember?\"",
          "\"I’m trying to remember,\" she said, gently tapping her forehead. \"Give me a moment, and I will write them down.\" She reached over for a pencil and paper, her focus intense.",
          "I felt a sudden urge to jump out of bed, and so I did.",
          "Right then, our son started giggling. I looked down, and his eyes were wide, staring deep into mine. I paused, recognized his glance, and gave him a huge smile. He immediately motioned for me to pick him up.",
          "I picked him up, and we both looked down at my wife, who was still furiously writing in her notebook. We smiled knowingly at the goddess of the house and headed to the stairs to check on our garden and GreenHouse."
        ]
      },
      {
        "id": "spread-4",
        "title": "0615: The Garden & Greenhouse",
        "hour": "0615",
        "image": "/images/book/v1-03-garden-greenhouse.webp",
        "paragraphs": [
          "The first thing I do when I get up is head to the gardens. I love starting my day witnessing the sheer abundance that Earth freely offers. It sets the tone for my day and reminds me that the reality of our Earth is abundance. Anything that pretends otherwise is merely a game humans are playing.",
          "I go immediately because I'm excited: to see what new plants have grown, what new flowers might have bloomed, what new fruits might be releasing their perfume, what new birds are emerging in our beautiful oasis, and what other surprises life may bring today! Every year we have lived here, the land has grown more abundant. We are always seeing new animals emerge and re-emerge, new flowers bloom, and new scents to explore. We even saw a healthy wolf pack recently, a species thought to have been extinct here long ago. Watching life heal and return to her abundance has been breathtaking.",
          "As I reached the bottom of the stairs, my first step onto the ground was met with a nourishingly soft, warm, and squishy sensation. We have moss floors in our GreenHouse, which sits right outside our bedroom. Sharing bedroom air with a greenhouse is like breathing in a rainforest every night.",
          "This is where the GreenHouse begins, encompassing the majority of the structure. Our family, like most of our neighbors, lives in a passively heated and cooled house. Half the floor is live moss, and the other half is oil-rubbed clay, formed into patterns and mosaics I created while building the house. The upstairs rooms have oiled wooden floors. I poured love into every piece as I built her, so every day here reminds me of what it felt like to create her. This house is an extension of me and my love for the family that thrives here.",
          "The transition from the wooden floors of the bedroom to the mossy floors of our living room and GreenHouse is my favorite part of the house.",
          "Right at the base of the stairs, my son squirmed out of my arms, motioning that he wanted down. I put him down, and within a breath, he ran off to a plump berry he had spotted (likely why he wanted down). He picked it off and shoved it into his mouth with a massive grin.",
          "I let my gaze soften, and my mind started spotting all the new fruits and berries that had emerged this morning. Yes! I love these berries! We keep wicker baskets right at the base of the stairs, and I picked one up, starting my walk through the garden to collect breakfast.",
          "Blueberry, raspberry, strawberry, serviceberry, huckleberry, mint, celery, cucumber, stevia, limes, kale, greens, pears, and apples: every step offered a new ingredient for my morning smoothie. Every other berry I collected, I simply ate. I aim to eat at least half my diet straight from plant to mouth. It is the most nutritious and delicious way to eat, and it's when food holds the most bio-photons, the light all life emits. Once a plant is picked, 80% of its detectable light is gone within about four hours, so foods like berries and leaves are best eaten super fresh.",
          "Just then, I spotted a ridiculously plump purple and pink raspberry!",
          "This one came from a new plant, a hybrid we created between thirty different raspberry plants from last year’s garden. This is the second generation, and what I found was the first raspberry of this new species! Or perhaps it's merely a new variety. I’ll have to test it, but the color suggested something new. I popped the berry in my mouth.",
          "The flavor exploded, a cocktail of sensations flooding my body. Is this even a raspberry? I feel high! I stood still for a moment, letting the juice and the flavor consume me. The first thing I had tasted this morning was something new, perhaps never tasted before. Pure joy.",
          "As I enjoyed the flavors, I used my tongue to secure a few of the seeds. I began to imagine a trellis of these new berries, growing on a thornless vine over the entry of our doorway inside the house. I held that thought and let the vision grow in my mind. I saw where to plant the seeds to start the trellis and how to guide the vines up. I stood there a moment longer, savoring what I had just tasted, before heading over to plant the seeds with gratitude.",
          "All the while, my son was busy stuffing himself with various berries. I wondered if everything he tasted was as overwhelming and delightful as that raspberry was for me.",
          "\"We're growing more of these for sure,\" I said to him, as he reached for a berry of his own.",
          "I went to the edge of the greenhouse, where a large stained-glass door stood in the clear glass walls. I visualized the trellis again and where the vines would grow, planting the seeds with the intention of a marvelous, thorn-free berry tunnel to welcome us into our home.",
          "I hadn't even stepped outside, and I had already nourished myself and extended my garden. \"Well done, me,\" I chuckled to myself as I opened the door separating our GreenHouse from the Food Forest outside."
        ]
      },
      {
        "id": "spread-5",
        "title": "0630: Stepping into the Food Forest",
        "hour": "0630",
        "image": "/images/book/v1-04-food-forest.webp",
        "paragraphs": [
          "I stepped outside into a meadow beneath a living trellis of seven-plus varieties of apple trees woven with over twenty varieties of grapes and thirty-plus varieties of beans, a rainbow of color above my head. This time of year, everything seemed to be fruiting!",
          "I reached up and grabbed a vine bursting with ripe grapes. I plucked and ate a few that called to me as I collected a couple of bushels. They were delicious, and I knew they offered the perfect medicine to start the day. I imagined the medicinal ferments I would be brewing with the grapes later in the season as I plucked a few more bunches for my basket.",
          "Stepping out underneath the living trellis, I caught sight of the dawn over the rolling green hills of the food forests in the distance. These hills, I reflected, used to be a monoculture, losing an inch or two of soil every year. Now, we were a thriving temperate rainforest, and life had been returning in droves.",
          "Just then, I felt a slight ping on my shoulder. I looked up immediately to see Crow, my friend, had landed. He loves riding with me as I walk around the forest looking for food. Sometimes he comes down with a seed in his mouth for me to crack. That’s how I first earned his trust. Today he was just here as a friend.",
          "I looked down to my left, toward the entry of our Family Food Forest. At the base of our thirteen-year-old oak tree sat three squirrels, next to a big pile of acorns they'd just gathered. Our neighbors taught their squirrels to gather nuts and mushrooms in exchange for massages. Now, these squirrels were trying it with us.",
          "As soon as I noticed them, my son entered my view, running over to the squirrels and the acorn pile. When he was born, our community had gifted him a bunch of baby animals rescued from a forest fire: a baby bear, deer, dog, ducks, geese, beavers, otters, chickens, and more. Twenty-one animals in total. They all grew up together, and every one of them is friends with my son. Throughout the day he gets greetings from fifteen-plus different animals, which makes it one of my favorite times to play with our furry friends. Three were hunted by other animals in the first year as we rewilded the land around us, but the survivors are still our friends.",
          "Leaning against the trunk of the oak was a hardened copper machete, and I grabbed it. The machete is my primary tool for maintaining a food forest, for clearing a path and for the practice of 'chop and drop,' which feeds other plants. Our animals take care of most of the 'weed' plants, so selective cutting with the machete and planting seeds is all I do now to maintain the forest. Everything else is harvesting: food, fiber, medicine, firewood, and whatever else we need to thrive.",
          "As we walked through the thick canopy, we saw thirteen-year-old chestnut trees now thirty feet high, and underneath them: Oaks, Maples, Apple, Pawpaw, Persimmon, Elderberry, Black Walnut, and others.",
          "My son was barely following behind me, fully engaged in playing with the squirrels running around him. As he played, I spoke out loud.",
          "\"I'm cutting down the elephant grass to feed this fig tree by putting the grass at the base like this. More accurately, I'm feeding the good guys that live in the soil that will help the fig tree stay healthy. The grass likes a good trim after it's been able to get really tall like this,\" I gestured to the three-foot-tall grasses. \"Now it's also really good food for your friends like Deer or Lamb, too!\"",
          "I kept walking through the forest, picking food and cutting grass. After about five minutes, I looked back to find he had lost interest in my lecture and run off toward something else. I looked up to see Fox poking her head out from behind a Chestnut tree. I think she just set up a new den under the roots, and we’re hoping she’s pregnant! I smiled as my son ran over to her.",
          "I looked down at my basket and realized I had filled it up. My mind suddenly shifted focus: Did I want to go create with my friends today? I reflected on how lovely it is to create only when I feel inspired.",
          "A distant memory surfaced, of being coerced to work so I could pay rent and eat. I shuddered. I closed my eyes and took a deep breath, consciously breathing that memory out. It still lives deep in me and needs a breath now and again to find its way out. I sighed out the tension, grounded in knowing that the land under my house is in my lifelong stewardship, and that all my needs will be met by the water we guide, the plants we grow, and the love we share with all the beings of this Earth around us. I felt completely safe and in harmony with life.",
          "As I opened my eyes and saw my son laughing with Fox, I burst out laughing, grateful that my son will never know that stress, that pain, and that unforgettable trauma. My heart was full of love, and a surge of energy jolted through my body. I felt like running!",
          "My mind shifted: maybe I'll head to the community center after breakfast and get a workout in helping 'pound some tires' for the next EarthShip we're building.",
          "I noticed my son was already deep in the forest with his furry friends and sprinted back to the house. I knew he was safe. Our hectare of land, which we call our home, is surrounded by a living fence that provides our 'family domain' privacy and safety. Every family in this neighborhood has one. Some animals can traverse them, but humans cannot, so our children can roam freely without worry.",
          "I jogged past the East wall of my house, which is insulated by honey bees. Bees make amazing insulation, keeping their homes at the perfect temperature all year. Their rhythmic, hypnotic buzz is always a pleasure to meditate and think beside. And of course they make a store of dense, life-giving calories that never rots. We occasionally remove a few slats in the wall and break off some chunks of pure honeycomb, but the majority remains as our security storage in case of emergencies."
        ]
      },
      {
        "id": "spread-6",
        "title": "0717: Sunrise",
        "hour": "0717",
        "image": "/images/book/v1-05-sunrise-tower.webp",
        "paragraphs": [
          "I got back home, out of breath from giving that sprint everything I had! As I caught my breath, I saw my wife under the living trellis with a mouth full of grapes, smiling.",
          "\"Good Morning, my love! Our son's out with Fox and Friends.\" I laughed to myself, pleased with my pun.",
          "She smiled back blankly. \"You know, ‘Fox and Friends,’ like that morning news show the empire had... No?\" Her face made it clear she didn't care at all about my pun.",
          "\"Well, anyway, do you want to go catch the sunrise?\"",
          "\"Of course, I'm already ready!\"",
          "I grabbed her hand, and we turned to head off to our sunrise spot.",
          "We walk barefoot everywhere, and we’ve made our paths out of sawdust, fluffy humus, mycelium, and moss. Every step is soft and glorious, warm from the living soil (microorganisms and organic matter generate real heat). Our floors and walkways heat and cool themselves and are always the right temperature.",
          "Science in the early 2000s was only beginning to glimpse the tip of the iceberg of Kingdom-to-Kingdom communication: how animals communicate with plants, fungi, and so on. As we walk barefoot, the oils and energy from our feet are transferred through the water of the moist moss into the microorganism-rich soil. The mycelial network can then listen to our signals, communicating our needs and health status to the plants that grow our food, helping them understand our nutritional deficiencies. This requires us to walk barefoot on moist, living ground, where our gardens share the same mycelial network as our walkways. Our ancestors were born into this conversation with all of life and never separated from it.",
          "As I reflected on this, I appreciated how happy my feet felt and laughed at the memory of the silly, exhausting shoes my old jobs made me wear.",
          "Our walk was full of morning glories and other nighttime flowers, accompanied by the chirping of hundreds of birds waking up in the forests above us. We walked through our food forest up a small hill to the top, where we have a twenty-foot tower made of roughly stacked stones and rocks. This is our 'climbing wall tower,' which we love.",
          "It’s a great way to wake up the body, climbing up to greet the sun! The tower takes some real rock climbing, and there are ten different routes, from moderate to super intense. We designed it this way because we love rock climbing, and it was easier to build a stone tower than to put in stairs and an official structure. Plus, it's far more gorgeous: moss and small plants have already started filling it in, making it a natural part of our landscape.",
          "We climbed up, facing our favorite routes, just in time to catch the first direct morning rays as they rose over the distant mountains. We stared into the sun and breathed in the first light of the day, my entire being lighting up as I felt every cell in my body drink in the sunlight. As I breathed out, every care in my world vanished.",
          "I suddenly became aware of the hand I was holding. It felt warm and alive. I turned to see my wife staring at me, and our eyes caught. Without hesitation, we moved into a gentle kiss, and she melted into my arms. We let the sun hold us as we held each other.",
          "As we embraced, my mind flashed to my son, visualizing him playing in the Forest with all his furry friends. I smiled, knowing he is fully connected to Earth. He has eaten 'plant-to-mouth' his whole life, as one with the forest.",
          "I'm still navigating the transition from the degenerative civilizations of separation, feeling I haven't fully crossed over. But perhaps my role is to be a bridge, and it's our children who will truly inhabit this new world, and their children, an even deeper extension of this new reality we are creating together. I smiled, feeling that deep sense of relaxation and gratitude for the life I'm living and the life we're able to provide for our son.",
          "We continued holding each other for what felt like an eternal rest (though it may have only been seven minutes), our hearts beating in rhythm as we relaxed further into each other's hold. We turned our gaze back to the sun, catching the morning rays directly. Sun gazing, tanning, and generally loving the sun is a big part of our lives, and every morning we give gratitude to the sun for the life it brings, setting the tone for the day. We stared into the sun, and I allowed my mind to drift off, clearing it of all thoughts."
        ]
      },
      {
        "id": "spread-7",
        "title": "0900: Morning Swim",
        "hour": "0900",
        "image": "/images/book/v1-06-morning-swim.webp",
        "paragraphs": [
          "As we walked back to our home, we came across our pond and natural swimming pool. On the glassy surface, we saw Geese and Ducks resting in the early morning light. I paused to take in the beauty of our world and the landscapes life creates. I found myself breathing deeper to take in all the information flowing through this place, and as I did, a morning swim called to me.",
          "I turned to my wife and nodded toward the lake. She smiled, and we tore off our clothes, running to the water and diving in.",
          "We drink the water while we swim. We know it is cleaner and healthier than any tap or bottled water, and swimming in the same element you drink feels like perfect harmony. Running water is key to creating healthy water; stagnant water is dead water. Even the old empires knew this, which is why they kept their water flowing through springs, taps, and fountains. We have resurrected two springs on our land, and a fresh spring river weaves through everyone's homestead. Each living fence is planted with filter plants and Beaver Dams so the water is naturally cleaned each time it exits and enters a homestead. Our waters connect us, a constant reminder of our interdependence in this community of life."
        ]
      },
      {
        "id": "spread-8",
        "title": "0930: Play",
        "hour": "0930",
        "image": "/images/book/v1-07-play-bear.webp",
        "paragraphs": [
          "By 9:30, we were out of the water. My wife was enjoying a tea of fresh herbs she had just gathered. Our son, whom we had been passively watching play in the garden, now came over to see if I wanted to play with him. I absolutely did! I ran into the grass, and he followed me, laughing.",
          "The nutrients we wash off our hands and bodies from our sinks and showers are filtered into an under-the-greenhouse water filtration system. This system turns our gray and black water into healthy soil to grow our gardens, all passively. I never have to water or fertilize my GreenHouse. We catch and store rainwater on our roof so that our plumbing is gravity-fed.",
          "I paused to take it all in. As if on divine timing, my phone buzzed just as I felt completely refreshed.",
          "Isla has requested a massage. She is one of our NeighborGood members, and we earn tokens through a mutual credit system by meeting each other's needs. Feeling full and charged with energy, I decided to accept her request. The app offered me a few times, and I picked 'high noon,' setting the location to the pergola next to the lake and community orchards, where an open massage table and room were available.",
          "I then messaged Cece, my son's godmother, a retiree who always wanted to be a mother of many. Now, in the community, she has five or six godchildren, and her days are full of children and love. She is an incredible human who deeply loves our son, and we are happy to share him with her.",
          "\"Hey, Cece, are you available today from 12:00 to play with our little one?\"",
          "I also shared my full schedule: \"Hey love, I've got a massage today at 12:00 and a recording with the team during the golden hour for best lighting. I’m also thinking of getting my workout in today by building some houses! And we have a fire tonight as well, some singing and a drum circle. The garden circle just finished planting for the fall season, and we want to play some music for the seedlings and fungi!\"",
          "Just then, Bear joined us, barreling out of the food forest and splashing into the pond beside us.",
          "The pond, or natural swimming pool, mimics the depth and dimensions of a home swimming pool, but it is cleaned by plants, not chlorine, so it remains healthy. For years, I avoided swimming pools after learning how harmful chlorinated, dead water was. Here, we have the opposite. As a bonus, we fertilize the plants that drink from this pond and let them learn more about us and our needs. We’ve been experimenting with this, watching plants adapt to our needs and our palates the more they get to know us. The chemicals our bodies give off seem to tell the plants what we want and need, a science Russian-speaking countries have been advancing for decades, exploring how plants take in information from our dead skin, body oils, and microbial life to nourish us better.",
          "Our family has been with this bear since he was a cub. His family shares our land, and we helped them build a den on the back side of our hectare for winter hibernation. We’re also neighbors to a national park, giving Bear more room to roam freely, but he loves playing with us and seems to spend a good part of most days following my son around. I can see why: my son started giggling at Bear’s entrance, and Bear rushed over to lick his little face.",
          "Lying by the shore, soaking up the morning sun, I noticed what was missing: the sound of millions of tiny explosions. For far too many years, my consciousness was bombarded nearly every waking minute with the sounds of internal combustion engines: lawnmowers, leaf blowers, weed whackers, cars, planes, helicopters. Our community had banned them all. We still do everything we need; we’ve simply evolved beyond the primitive technology of using tiny explosions to get things done.",
          "As I lay there, I suddenly noticed a beetle take flight. Watching its tiny wings unfold and vibrate to lift such a massive body so easily, I had a moment of clarity, an idea for the Dirigible DAO (an organization that builds extremely energy-efficient flying ships). They have a quest program where you can submit design improvements and get paid if they’re used. I thought this insight might improve their propulsion systems even further.",
          "I remembered I was only thirty minutes away from my massage appointment and got up to start heading over."
        ]
      },
      {
        "id": "spread-9",
        "title": "1100: Journey to the Center",
        "hour": "1100",
        "image": "/images/book/v1-09-journey-center.webp",
        "paragraphs": [
          "Walking back on the path towards the massage house, I passed a group of humans of all ages, from five to seventy. There were about thirty people walking through the forest. This is a daily community ritual: a Learning Journey through the forest, guided by our Forest School Curriculum. The curriculum, in short, is designed to help children think clearer and faster, feel deeper and more completely, and learn to trust their bodies and their gut/deeper intelligence. This is a lifelong journey we all go on together. It naturally spins off into 'circles' where deeper learning happens, such as a circle around building an addition to the school, learning all the woodworking, natural building, math, and science that goes into it. This is our take on 'school': self-organized learning journeys for humans of all ages. Parents can invite their children to attend and even participate or facilitate themselves. Everyone in our village is a master of something practical for a beautiful life, so we take turns facilitating these journeys.",
          "I heard a crunching of branches to my right and quickly looked to catch three, or maybe five, otters running through the bushes. Two stopped and looked at me while the rest carried on toward the lake. After a moment's hesitation, they started sprinting at me. When they were three feet away, they jumped up at my chest. I was barely able to catch them, nearly falling over from their weight as I burst out laughing. They started crawling all over my chest, shoulders, and upper back, and I guided myself into a slow fall to the mossy earth to start wrestling with them. I laughed uncontrollably as Otter found my armpit under my shirt and began licking me.",
          "From behind some trees at the far end of the lake, an alpaca emerged with a young boy snuggled on top, riding down to the lakeside. Almost every child here is growing up with at least one close animal friend. Our reality looks increasingly like a Pokémon world, with everyone and their animals living and working alongside us. • Squirrels help us gather chestnuts (one of our staple crops) in the fall. • Bears help us dig trenches, break branches, and move large boulders. • Beavers assist with water stewardship, ensuring our forests stay hydrated. • Alpacas help us stay warm in the winter; every spring, when they want a haircut, we weave their fur into the most ridiculously comfortable clothing.",
          "These beings also provide us with friendship, kinship, and joy. Part of our education system is asking all humans to observe and consider how we could harmonize with each animal and what role they might play in our Regenerative civilization. Every year, we discover new things about them as our sciences have evolved to focus on the living world and how we can best steward Earth.",
          "It's no easy task staying in love and co-creating deeper experiences of love. I hear from couples who've just joined about how much their old societies actively worked against conscious coupling. It's strange to me to think that a society would design itself to make love harder to experience. Our culture does the exact opposite; we have consciously designed our society to encourage and support love. We know that loving people are more creative, inspired, constructive, and beautiful people to be around."
        ]
      },
      {
        "id": "spread-10",
        "title": "1200: Massage",
        "hour": "1200",
        "image": "/images/book/v1-08-massage-pergola.webp",
        "paragraphs": [
          "This offering is as much a gift of healing for others as it is for myself. In my tradition, we are taught that if we channel healing from the Source and give it to others in pure love and gratitude, the healing energy and chemicals flow through us as well. When I give just a few massages a month, giving them is energizing, even ecstatic.",
          "I shuddered again, remembering the years when massage was my primary job and source of income. It burnt me out many times. I once again found myself in a moment of gratitude, knowing I’ll never have to work against my will again.",
          "Near the shore of the pond, I started gathering some medicinal and aromatic plants like lavender, lemongrass, roses, and other flowers to bring with me for the massage oils and scents.",
          "As I reached the water, my jaw relaxed and dropped a bit as I watched a flock of Geese land in the water, honking and making an absolute scene. Some of the Geese performed acrobatics in the air before landing in various ways in the water. One gracefully trailed her foot across the pond for a dozen meters before picking back up in flight.",
          "I smiled, and my body felt completely at rest as I sent some love into the plants, focusing this energy into my palms so I could channel that love into the massage. I thanked the Geese and Nature for the inspiration.",
          "Attached to the pond-side massage room is a small greenhouse, where we grow aloe vera, avocado, and other plants useful for massage. I grabbed three fresh avocados from the tree before heading into the massage room.",
          "As always, she’s already waiting for me on the table in a state of deep relaxation. I start by playing the sound bowls and hand pans in the room so my state can align with hers, cohering at a similar frequency before I touch her.",
          "Using the tips of my fingers, I pressed into her legs and found a point of tension. I held my mind on that tension and consciously imagined my right hand (electric) emitting energy into this point and my left hand (magnetic) receiving it back out. As I held the spot, I sensed the muscles around the tension also tense up. I maintained the pressure and breathed deeply until, with a soft, involuntary sigh of relief from her, the muscles released. I followed this process, finding and releasing other nodes of tension in her body before we finished with a cooling dip in the water."
        ]
      },
      {
        "id": "spread-11",
        "title": "1400: Walk to Community Center",
        "hour": "1400",
        "image": null,
        "paragraphs": [
          "Walking to the build site, I watched an eagle and two hawks fight. The eagle killed one hawk and took over the territory. It was quite the show, watching the ecosystem evolve in real time.",
          "I looked back down at the path and noticed a llama chomping on the greens of our walkway. I maintained eye contact as I walked up to her. As I got close, she stepped forward softly, suggesting that I was okay to advance. I kept my pace forward and came in to give her soft fur a hug. Mmm, llama hugs are so soft! I let myself sink into the experience of hugging this llama for the first time.",
          "We have our furry friends do all the mowing for us. Lawnmowers were such a silly, annoying, and smelly technology. We plant out the areas we want to be walkways with about thirty different plants that are all the alpacas’ favorites (or the favorites of whatever furry animal we want to be hanging out with). That way, they stick to eating the walkways, keeping them trimmed and getting full there so they don't need to bother with the foods we love. Of course, sometimes they like to eat the food we like as well, and in that case, we just plant more.",
          "As I was hugging my new friend, I noticed some grapes trellising up a young fruit tree at the side of the pathway. I released my hug and moved towards them, picking the ripest-looking bunch and leaving all the others. I plucked off a grape and immediately put it in my mouth. I offered the llama a grape, but she rejected it, going back down to her favorite salad."
        ]
      },
      {
        "id": "spread-12",
        "title": "1430: Workout and Build",
        "hour": "1430",
        "image": "/images/book/v1-10-community-center.webp",
        "paragraphs": [
          "I walked through the arched doorway of the community center. On the wall to the right hung a framed side-by-side comparison. It showed the overhead picture of the 2,500-acre family farm from thirteen years ago, after decades of monocrop industrial farming, next to our seven-year anniversary photo.",
          "The old farm, even at the peak of its industrial production, never grew as much to sell, or fed and housed as many people and animals, as we do now. We passed it just seven years in.",
          "Food is our primary export, as we are an agricultural NeighborGood. Other projects focus on different exports, such as the community building Airships and repairable 3D printers for hemp-plastic. I'm looking forward to our next census next year, as I know all those numbers will be much higher. It takes a good seven years for food forests to get established and start yielding from trees. By year fourteen, the trees have a solid foundation and steady production. After this point, the majority of the work shifts to chopping excess growth and harvesting food, firewood, and medicines. Our chestnut trees (the foundation of our food forest) will continue growing for hundreds of years, steadily increasing our productivity.",
          "Today, we've almost reached our land's capacity for families at this location, with only fourteen more sites to go. We are looking to transition our community into an \"Incubator Village\" that will be able to support more families in setting up other villages like this. When we got started here, there were almost five billion hectares of arable land. Under our model, using just converted farmland, we are able to nourish and house ten billion humans and countless non-human animals. Last we checked, only one billion hectares had been converted, so we still have a long way to go.",
          "I looked to the left and saw the vaulted circular room of our main community center and headed straight to the Game Board, the software program that helps organize our community. Our tools are designed to cut the time we spend coordinating, and they never try to addict or manipulate us. For fun, we track how much time we collectively spend on them. If that number goes down, we celebrate, because it means we are meeting our needs with less effort. Our society won’t get stuck in a work-all-day mentality from tools designed to addict us.",
          "We’ve found we prefer to shape proposals on the tools rather than in physical meetings. People are wide awake and creative at different times, so letting everyone contribute to governance whenever inspiration strikes, across a wide window, works better than forcing everyone into a room at a set time. It has also changed our social dynamics: the personalities that used to override and hijack in-person sessions lose their grip online. I’ve found the digital sessions bring out more creativity and better decisions than the in-person ones. They also suit our lifestyle, where we want to be in flow day to day and keep set times to a minimum, leaving more room for synchronicity, inspiration, and spontaneity.",
          "I can access this on my phone as well, but I love playing with it on the big touch screen of our community center. I remembered that I hadn’t participated in governance this cycle yet and pulled out my phone to log in to the big screen.",
          "I checked the latest proposals and saw one was up for 'Completed: Commercial Kitchen.' Awesome! Jeff finally finished the kitchen-by-the-lake. Soon I'll be able to propose my idea for events in that space. I'll draft it later, and maybe I’ll go see the kitchen for myself before voting. Our community finances are all transparent and governed directly by the community. We found this an important step to prevent 'cultish' patterns of power and wealth concentration. In too many old communities, concentrating power (money) in one person or a small group led to failure. The other main job of these tools is transparent, directly democratic governance over how our community uses shared resources.",
          "I tapped the 'Builders Circle' icon to see their flow for the day and who was facilitating the build. Building new homes for future members is one of the ways our community acquires some old 'empire currency' reserves (for taxes and to provide an exchange for our community currency). We sell new members who have the resources a glorious home, lovingly built by the community.",
          "Before I got to the site, I pulled up the schedule app Nestr+Hypha on my phone to see who was leading the build and what roles were already filled or open for the day. This way, I could participate in the build without causing too much disruption. I noticed there were openings for more 'tire pounders.'",
          "\"There’s always openings here,\" I laughed to myself.",
          "I selected that role and plugged in for a two-hour spot. Tires are part of our 'waste to resources' stream in our community, where we repurpose the trash from the old world into functional art. We use this stream to build our EarthShips, turning the remnants of a destructive past into new, regenerative homes.",
          "Stepping back out through the arched doorway, I was struck by how alive the land was. First I saw the pond, surrounded by fifteen acres of artfully stewarded edible landscaping. The space was a living masterpiece: over 300 types of flowers, 15,000 species of edible plants, and more than 200,000 varieties of those species. Hundreds of species of non-edible native plants thrive here too, and new species of birds regularly fly in. We find a new species to identify almost weekly now.",
          "Our community food forest is one of the most biodiverse places in our entire Bioregion, and the pond alone holds over 400 species of water-purifying plants. It’s our natural swimming area and our community seed bank, which is why diversity is our singular focus here.",
          "Humans don’t keep up this abundance alone. Every living being helps hold this ecosystem together. In our neighborhood, every human family has selected a keystone animal to be their guide, or ‘familiar,’ just as our ancestors did. We’ve remembered how to connect more deeply with animals, and our culture has learned to speak with an ever-growing number of our more-than-human family.",
          "We see animals as our kin. When we’re in non-ordinary states of consciousness or practicing non-ordinary Magick, the spirits of these beings may support, guide, and protect us, just as we support and protect them in the material world. This relationship is what supports a growing abundance for all and weaves so much Magick into our day-to-day lives as we play, create, and thrive together.",
          "As I took my first deep breath of the fragrant air, I ran straight into a friend. I saw her face, noticed the familiar shirt she was wearing, and my mind went straight back to a moment we shared on this very spot ten years ago, when she was wearing that same shirt.",
          "We were just three years into the project, still figuring out all our community agreements. I remember stepping outside and seeing her face, tight with furious anger, because the Fox that shares my land had killed one of her chickens the night before. She had wanted justice. That moment showed us we needed a \"Governance Circle\" in our community to come up with a shared agreement on how we interact with the more-than-human world we share here.",
          "My mind snapped back to the present, and I blurted out, a wide grin spreading across my face, \"It was ten years ago when I met you here, screaming at me about Fox!\"",
          "\"Wow...\" she murmured, stopping mid-step to let the memory wash over her. After a long moment of reflection, she burst out laughing.",
          "\"Wow… we've been through some stuff, eh?\" she said, still chuckling as she stepped in for a long hug. We hugged deeply, breathing together, feeling the hormones wash through our bodies. We are all aware that longer hugs release more of the \"love cocktail\" of hormones that keep us healthy and happy, so we hug long and often.",
          "Just as we pulled apart, I noticed her Otter friend by her side dart off behind me. I turned my head and saw Otter running up to Bear, my son's best friend, who it seemed had followed me to the center. Bear is our second generation; we had saved his mother and her cubs from a forest fire a few months before my wife had our son. Bear and my son have grown up together and are nearly inseparable.",
          "Remembering this, I released the embrace and quickly scanned the area. \"Usually when Bear is around, my son is, too! Do you see him?\"",
          "\"I haven't,\" she replied.",
          "I instinctively reached for the radio on my hip and pulled it up to my mouth. \"Hey babe, is our son with you?\"",
          "As I waited for her to reply, my friend walked over to Otter and Bear to say hello. We are one of only two families with Bears in the NeighborGood, and everyone really enjoys his hugs and cuddles. Bear hugs are the best hugs.",
          "\"Hey!\" The sound of my wife’s voice came from the radio on my hip. \"Yeah, I've been playing with him. We decided to go to Forest School today. Why?\"",
          "I picked up the radio to respond. \"Bear just found me, and I was wondering if he came with me… anyway, enjoy school, my love. I'm going to go get my workout in and then I'll see you during the golden hour for the recording. We'll eat dinner when we get back home.\"",
          "I listened to her sign off with a loving sigh, my heart full, and turned back to my friend, who was still petting Bear.",
          "\"Looks like your Otter is giving Bear a massage,\" I noted, watching the two animals.",
          "\"He does that sometimes,\" she said, giving me a knowing glance. \"What are you up to next?\"",
          "\"Just heading to the EarthShip build. I’m doing a couple hours of tire pounding to work up a sweat.\"",
          "\"Perfect. I’ll meet you there in an hour, but for now, I’m off to the Herbalist Circle.\"",
          "\"See you there,\" I replied.",
          "I gave her another hug, and then turned toward the build site, ready to feel the rhythm of the work.",
          "I head to the build site through the ever-present, dense food forests on our land. The first 12 families to move onto the land were all deep into land stewardship, indigenous agriculturists and permaculturists who went straight to healing the land and planting food forests everywhere, knowing we could clear a bit of space later if we ever needed it.",
          "In places we know we're going to build, sometimes we grow hemp for a few years to heal the land and to grow the materials to build with. The artistic buildings we make with molded hemp-crete and ceramic domes are breathtaking, or rather breath-giving, because their style and construction clean the air, maximize airflow, and prevent mold.",
          "After finishing the day's building, I head off to swim with some of the members of the construction crew. We make our way to the nearby swimming hole, where we often run into the local otters, who love playing there.",
          "I spend some time rolling around on the lakeshore, eating sun-warmed peaches that burst with juice all over my face, before washing off the sticky sweetness in the cool water."
        ]
      },
      {
        "id": "spread-13",
        "title": "1630: Food Circle Meal & Conflict at Lunch!!!",
        "hour": "1630",
        "image": "/images/book/v1-11-food-circle.webp",
        "paragraphs": [
          "After the swim, I head to the community center for our community potluck meal, a 'food circle.' A few members hold regular roles to coordinate the basics of each meal, but otherwise, everyone who comes brings a gift to share.",
          "About half of the attendees seem to collect their contributions on their way to the meal, grabbing fresh produce or foraged ingredients as they walk. Many of our neighbors are passionate about food, constantly experimenting and crafting new treats. Today's table features delights like Chicken of the Woods skewers and dehydrated Lion's Mane crackers, among many other nourishing dishes.",
          "Before eating, we pause for a collective prayer over the food, connecting with the science that shows how our consciousness affects water molecules and all life, so we can intentionally structure our food and fill it with positive energy.",
          "Then a moment of tension arises: a crisis! It seems I committed to something and didn't follow through, and the oversight caused a minor disturbance for someone.",
          "Nearby, a healer begins sharing a story, recalling her past life working in the Emergency Room. She speaks of the immense stress, the intensity, and the constant feeling of fighting against the body's own innate wisdom. Now, she has learned to trust the body's intelligence and work with its processes. Instead of fighting fevers and suppressing detox symptoms, she assists them, knowing that the body intelligently creates a fever to burn off what no longer serves. Fighting the fever, she explains, only forces the body to expend more energy and could lead to exhaustion, even death, something she witnessed too often in the ER. \"How many deaths did my own actions cause?\" She shudders as the old thought intrudes again. She stops, takes a few deep breaths, and offers herself forgiveness for her past ignorance.",
          "She then shifts the conversation, sharing the beauty of a recent birth ceremony in the community, a no-cord-cutting, no-stress, love-centered event."
        ]
      },
      {
        "id": "spread-14",
        "title": "1700: Play with my son",
        "hour": "1700",
        "image": "/images/book/v1-12-play-with-son.webp",
        "paragraphs": [
          "After the meal, I take a swim in the pond with my wife and son. Later, we gather food and make a stew using forest-fresh ingredients, which we cook over an open fire. We eat dinner right there in the food forest, sharing the space with the local animals.",
          "I take another refreshing swim in the pond, feeling the cool water send shockwaves through my body. As I surface, I catch the scent of flowers. Is it jasmine? My nose is so inspired that I follow the sweet scent to its source.",
          "We play around in our meadow by the pond, and I roll around on our soft moss patch, a favorite spot for sunbathing.",
          "I turn over and catch my young son staring into my eyes. I stop and stare deeply back, noticing the dancing twinkles across his piercing blue eyes. My heart softens, and I feel my pulse slow as time and space seem to dissolve around us.",
          "I keep staring and notice his smile growing wider. Then I feel a warmth in my own jaw: I'm smiling bigger than I can ever remember.",
          "Just then, a Crow swoops in, landing right next to us, and begins picking at our berry bowl."
        ]
      },
      {
        "id": "spread-15",
        "title": "1926: Sunset Climb up to Our Food Forest Top",
        "hour": "1926",
        "image": "/images/book/v1-13-sunset-climb.webp",
        "paragraphs": [
          "Our walk up the gentle slope of the hill is one of my favorite parts of the full moon tradition. The sun is already dipping low, painting the sky orange and purple and casting long, playful shadows. As we ascend, we gather ripe magenta berries from the thickets bordering the path, sweet gifts for the fire ceremony and the communal feast afterward. Three small mountain goats watch us from a higher ridge, curious as always. We wave to a family ahead of us, their voices a happy murmur on the twilight air, and exchange smiles with a couple descending, already smelling of woodsmoke and joy.",
          "We finally reach a clearing near the summit, our breath tasting of clean, cool air, and take a moment to watch the last sliver of the sun disappear below the horizon. The entire valley is now awash in soft, deep twilight. We stand in quiet gratitude for the land, for our community, and for the abundance all around us. With our basket of fruit now full, we turn toward the ceremonial grounds just over the crest of the hill.",
          "Every lunar month, on the full moon, the whole village takes the day off from everything else, and we all work together to put on an epic dance party and ceremony. Each month has a different theme to commemorate the cycle of the year. This is in addition to the eight celebrations that follow the solar cycle, which we use to organize our village economic system (for example, spring has a heavy focus on planting, while summer has a heavy focus on the retreat center, and so on).",
          "\"Tonight's the full moon. Should we start getting ready?\" she says with a twinkle in her eye.",
          "The distant rhythm of the drum beat is the first indication that we are almost to the ceremonial grounds."
        ]
      },
      {
        "id": "spread-16",
        "title": "2000: Fire, Dance, Drum and Song, a Full Moon Ceremony",
        "hour": "2000",
        "image": "/images/book/v1-14-fire-ceremony.webp",
        "paragraphs": [
          "Someone is going around the circle offering a plate of \"magic balls\" and \"potions,\" which are actually cacao/superfood balls and wild-fermented medicinal herbs (think wine, but magical and healthy). Apparently, they got the idea from the Greeks, who got it from the Etruscans, who got it from some other culture... who used to make magic cakes for their parties.",
          "I quickly pull out my phone and send them some \"Gratitude\" for the gifts. Three clicks, and I'm off the device and back to reality. Gratitude is part of our NeighborGood economic system and is similar to a mutual credit currency; it’s how we acknowledge gifts like this without the win-lose dynamics of conventional money.",
          "I look on as our \"Fire Keepers\" meditatively construct the fire. We build our fires in a way that maximizes \"biochar\" and minimizes smoke (lost CO2/Carbon). Similar to the Amazonian Stewards and their creation of \"terra preta\" (black earth), we're making biochar to feed our forests and grow deep, healthy soils. It also sequesters more carbon and helps our Earth into a healthier carbon and water cycle.",
          "Last month, we checked the depth and soil content of our primary community food forest and tested the carbon content and microbial life (which are made from carbon). We also averaged in the animals, and it turns out our land is using/storing about \\~350-400 tons of carbon per hectare! We hope these numbers help villages like ours spread faster as Nations struggle to reduce carbon in the air.",
          "I connect eyes with a dear friend, Elon, across the circle and head toward him.",
          "A few years back, we sat together in a \"men's circle,\" a place for men to gather, share, heal, and grow (women have one too), and I remember him saying:",
          "\"My lowest point in my life was just after I had been named one of the 100 wealthiest people on Earth.",
          "I had been working for this moment for decades, and when it finally arrived, I felt empty.",
          "I remember thinking, 'Imagine being so poor that your net worth can be measured in dollars.' I was being told that I had achieved something great, yet I felt empty.",
          "I was catapulted into a competition with the other 99 on that list, climbing and slipping in the rankings, sacrificing my real life for a slightly larger number. I made it to 80, though I felt even more empty, and at this point, I was well into my midlife crisis.",
          "I watched one of my ‘competitors,’ holding spot 20, divorce his wife, leave his children (though he was very diligent about the monthly alimony checks), and focus his whole life on getting into the top 10. He did it. Then he killed himself a few weeks later. That’s when it hit me.",
          "Reading his obituary was my rock bottom. My world changed that day, and I spent nearly a week incapable of speaking or getting out of bed. I knew that if my sense of self-worth was based on the illusion we call money, then my ‘self-worth’ could evaporate overnight, and I believe that's what happened to him. He reached his goals only to realize it was the wrong goal, and he lost everything he actually cared for in pursuit of it.”",
          "I say to him, \"I'll always remember what you said: 'Imagine being so poor your net worth can be measured in money.' That's really been a north star for me.\"",
          "Right then, Djembe, a woman in her 50s, joins the conversation.",
          "She had been a \"climate refugee,\" forced to leave her home city with her three kids. She didn't have any money, and the insurance company wasn't paying out.",
          "We intentionally created our NeighborGood with as much diversity as we could. That meant aligning on a shared vision (diversity there is a really big challenge) and seeking diversity in the backgrounds, worldviews, and experiences that brought each of us to that vision.",
          "This way, we’d see the truth, and the path to our shared mission, through a wider lens, covering each other’s blind spots and pooling more collective wisdom.",
          "Approximately 10% of the “Neighbors” in our village were able to join without money, offering their time and labor to the community over many years to cover their entry fees instead.",
          "“Do you want to go dancing? I would love for you to drum for me again!” she asks me.",
          "“My pleasure,” I respond, and I head over to the drum circle where 200 people (maybe more, it’s hard to tell now that these gatherings keep growing) are dancing.",
          "A while into the dance, and suddenly...",
          "\"What's that!? Stop the drumming!\" Someone shouts out from behind me.",
          "\"STOP THE DRUMMING!!\" More people chime in, and the drum beat abruptly slows.",
          "\"Quiet down! Do you all hear that?\"",
          "The dance floor comes to a halt, and it feels as if everyone is holding their breath. Life goes completely still. I notice the full moon and stars glittering across the vast and cloudless sky.",
          "That’s when I hear it: the distant howl of wolves.",
          "Then suddenly...",
          "\"Ow, ow, owwwwwwwwwww,\" a few people cry out in reply to the wolves' call.",
          "I know we're all about to join in on a communal howl.",
          "I bring my awareness down to my bare feet and notice the soft and warm soil. I imagine a thread of light coming straight from the center of the earth and up through my chest and into my lungs.",
          "I take a deep breath as I anticipate joining in, pulling the energy from deep within the earth, and I let out a:",
          "\"OW, OW, OWWWWWWWWWWWWWWW\"",
          "I feel the resonance of the howl move through my body as hundreds of voices call out to the full moon and our kindred wolves. This is only the second time we've heard them howl; the first time was the last full moon.",
          "Total silence follows.",
          "I take another deep breath as my feet start to warm. I imagine the beam of light from the center of the earth growing rapidly in size and engulfing my body with light.",
          "This time, as I howl out, I'm going to project the light to engulf everything my voice touches.",
          "\"OW, OW, OWWWWWWWWWWWWWWWWwwwwoooooooooooooo\"",
          "Silence…",
          "The wolves howl again, and this time it's twice as loud as before!",
          "\"Are they coming closer or just getting louder?\" someone whispers.",
          "I hear a deep, vibratory, enchanting sound as many people keep howling in overtones, creating a resonant circle between them, and I'm standing inside it. I can feel the vibrations in my own body and an almost instinctive urge to join in and build that vibration within myself.",
          "Feeling energy buzzing through my whole body, I look up to the moon in gratitude and awe when I hear a new voice call out.",
          "“Who wants to join me in a circle? I need eight others for this rite.”",
          "Several people immediately respond to the request, and the group disappears into the forest toward one of our ritual circles. The full moon is a powerful time. Many ancient mystery schools focused on the power of our Moon, recognizing how it governs so much of life, from the external tides and cycles of Earth's oceans to the internal tides and cycles of our hormones.",
          "“I wonder what they're planning on doing tonight?” I whisper to my wife.",
          "“I know,” she says with a warm and cozy smile. “But I'll wait until tomorrow to tell you.”",
          "At this point, we know our son is getting tired. I look to see him stacking some rocks and sticks into a tower and giggling each time a frog or other being jumps out from a rock he’s picked up.",
          "We call him over, and he runs to us as we silently leave the celebration and head toward home.",
          "On our walk back home, we enjoyed at least five shooting stars. Our village is fairly remote, and we have many community agreements around light and air pollution, so our views of the night sky are some of the best in the land."
        ]
      },
      {
        "id": "spread-17",
        "title": "2130: Our Son Sleeps and My Wife and I Talk About Our Day",
        "hour": "2130",
        "image": "/images/book/ch1-dawn-waking.webp",
        "paragraphs": [
          "I lie in bed thinking about how wonderful it is that I’m able to focus on being a father. I reflect on the memories I made with my family today and smile as I recall the purity of my son’s laughter by our meadow pond as Bear came barreling into the water.",
          "One of the best things about our culture is that it pays parents a basic salary for the first five years of their child’s life. That lets us connect deeply with the next generation so they mature (and, probably more importantly, gives parents time to mature) into healthier, more capable humans to co-create reality with. We’ve discovered that humans are magical beings, and when we aren’t dealing with endless traumas, we can create almost anything we desire. Free of them, we co-create our wildest paradises!",
          "Our “NeighborGood” (cooperative village) pays parents to raise the next generation. For the first five years after any birth, we pay parents a UBI (Universal Basic Income). This income is quite small in our village, as our food, shelter, energy, water, love, entertainment, purpose, and other needs are already covered by village life, which includes children of all ages. This system ensures parents can focus on parenting, commit to the profound changes that life asks of us as parents, and have time to maintain healthy relationships with our spouses, friends, and other loved ones. Our culture realized how much sense this made, so we just started doing it ourselves. Anyway…",
          "Before drifting off to sleep, my mind wanders, and random ideas start popping up into my head.",
          "“You know, if there was a solar flare tomorrow, and it knocked out all of technology, would I even care?”",
          "I tried to think how it would affect my ability to live a fulfilling life. I counted how many times I picked up my phone today: three or four, each just for a moment, to catch up with the community, send some tokens, or share my voice. Then I thought, yeah, if technology went down, not much would change. We would meet at the community center the next day and start playing our 'game' in physical reality. We don't need the tools to do it anymore. It might be slightly inconvenient, since we'd have to gather in person at set times of day to have our discussions instead of having them asynchronously. It would disrupt the flow of our days, but only ever so slightly.",
          "Maybe it would even be more fun to have our discussions in the amphitheater? I love it when we do those!",
          "I go to sleep knowing that I'm living in the real world, not staring at one of Plato's shadows."
        ]
      },
      {
        "id": "spread-18",
        "title": "Closing thoughts",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Since hunting stopped, we've noticed animals getting smarter and much friendlier. Our best theory so far: the most successful and intelligent animals now live longer, because they only need to outsmart predators of similar power, not Gods (humans with guns).",
          "If you enjoyed this book and feel a pull to reciprocate the energy, I gladly accept 'empire currency,' and it will go toward acquiring more land for regenerative stewardship.",
          "What about Taxes?",
          "I will pay no taxes this year. Like monks and nuns who serve a religious cause, all Members of a NeighborGood receive the same protections, because NeighborGoods are technically religious institutions in service of life and Earth (which includes our well-being). This structure lets members of our community opt out of the Empire and Monopoly Games completely. The NeighborGood institution also owns the land, which is tax-exempt. This way, we can put more of our effort into healing the land and each other and less into making money to pay taxes. If a member chooses to earn income (a.k.a. play a bit of the Monopoly game) beyond their roles and duties to the NeighborGood, that income is taxed personally. Members are free to choose how much of their life they spend playing each Game."
        ]
      },
      {
        "id": "spread-19",
        "title": "What about The State?",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Any country where a NeighborGood is established is very supportive, because it helps solve so many issues:",
          "1. Reduces pressure on already faulty infrastructure. Most NeighborGoods are 100% off-grid. 2. Sequesters carbon and pollution, helping nations meet their climate commitments. 3. Reduces waste and consumption, as NeighborGoods process 100% of waste on-site. 4. Neighbors’ consumption drops on average by over 95% as many of our needs are met directly in community and in relationship with life. For the gadgets we do want, we have a \"Materials Library\" where we can borrow anything from camping gear and cameras to kitchen appliances. 5. Reduces pressure on the housing market. Many members of a NeighborGood sell their old homes to move into a home they participated in building. NeighborGoods add to any country's housing stock while using marginal or degraded land away from existing cities, which also takes pressure off city infrastructure. 6. Produces high-quality, healthy food: enough to feed the inhabitants, with more to share toward stable, healthy food systems. 7. Even though a NeighborGood doesn't pay taxes, the economic benefits to the state outweigh the financial benefits that would have been gained through taxes."
        ]
      }
    ],
    "wordCount": 11321
  },
  {
    "slug": "neighborgood-illustrated",
    "volume": "Volume I",
    "title": "A Day in the Life of a ReGen NeighborGood",
    "subtitle": "The illustrated edition, for reading aloud",
    "description": "The same day told simply, made for children and for anyone who wants the picture before the philosophy. Watercolor on every page.",
    "cover": "/images/book/v1-03-garden-greenhouse.webp",
    "status": "published",
    "spreads": [
      {
        "id": "kids-1",
        "title": "A Day in the Life of a ReGen NeighborGood",
        "hour": null,
        "image": "/images/book/v1-cover-neighborgood.webp",
        "paragraphs": [
          "A Day in the Life of a Regenerative NeighborGood.",
          "Written by Rieki Cordon.",
          "A story about a world where people, animals, and nature live together in harmony."
        ]
      },
      {
        "id": "kids-2",
        "title": "Before We Begin",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Imagine waking up in a world where your home grows your breakfast, your neighbors are your best friends, the animals are part of your family, and every day feels like an adventure. This is the story of one day in a place called a NeighborGood: a village designed for life to thrive."
        ]
      },
      {
        "id": "kids-3",
        "title": "6:30 AM: Waking Up in the Greenhouse",
        "hour": null,
        "image": "/images/book/v1-02-wake-up.webp",
        "paragraphs": [
          "Our family wakes up inside a greenhouse attached to our home. Imagine opening your eyes to green leaves, warm sunlight, and the smell of fresh earth! The greenhouse keeps us cozy and grows food right where we sleep.",
          "My little son is already awake, stuffing his face with berries straight from the vine. I spot a brand-new raspberry, purple and pink! I pop it in my mouth and... WOW! It tastes like nothing I have ever tasted before. Pure joy!"
        ]
      },
      {
        "id": "kids-4",
        "title": "Planting the Berry Tunnel",
        "hour": null,
        "image": "/images/book/v1-03-garden-greenhouse.webp",
        "paragraphs": [
          "I save a few seeds from that amazing raspberry and plant them right by our door. I imagine a beautiful vine of these berries growing over our doorway: a berry tunnel to welcome us home!",
          "I have not even stepped outside yet, and I have already eaten breakfast and planted a new garden. Not bad for a morning!"
        ]
      },
      {
        "id": "kids-5",
        "title": "Stepping Into the Food Forest",
        "hour": null,
        "image": "/images/book/v1-04-food-forest.webp",
        "paragraphs": [
          "Outside, we walk under a living rainbow! Apple trees woven with grape vines and colorful beans create a canopy of colors above our heads. I reach up and grab a bunch of ripe grapes. Delicious!",
          "Looking out over the rolling green hills, I remember these used to be empty fields. Now they are a thriving forest full of life. Birds sing everywhere!"
        ]
      },
      {
        "id": "kids-6",
        "title": "Meeting Our Animal Friends",
        "hour": null,
        "image": null,
        "paragraphs": [
          "A friendly crow named Crow lands on my shoulder! He loves riding with me through the forest. Sometimes he brings me seeds to crack open. That is how we first became friends."
        ]
      },
      {
        "id": "kids-7",
        "title": "The Squirrels and the Acorns",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Under our big oak tree, three squirrels sit next to a pile of acorns they gathered! Our neighbors taught their squirrels to collect nuts in exchange for massages. Now these clever squirrels are trying it with us too!",
          "My son runs over to play with them. When he was born, our community gifted him twenty-one baby animals rescued from a forest fire: a bear cub, deer, ducks, otters, chickens, and more. They all grew up together as best friends!"
        ]
      },
      {
        "id": "kids-8",
        "title": "Fox and Friends",
        "hour": null,
        "image": null,
        "paragraphs": [
          "I look up to see Fox poking her head out from behind a chestnut tree. She just set up a new den under the roots, and we think she might be pregnant! My son runs over to say hello.",
          "We walk barefoot everywhere on paths made of soft moss and fluffy soil. Every step feels warm and wonderful. The living ground connects us to all the plants and fungi through a magical underground network!"
        ]
      },
      {
        "id": "kids-9",
        "title": "7:17 AM: Sunrise",
        "hour": null,
        "image": "/images/book/v1-05-sunrise-tower.webp",
        "paragraphs": [
          "My wife and I climb our stone tower to watch the sunrise! The tower is like a natural climbing wall covered in moss and tiny plants. There are ten different routes to climb, from easy to super challenging!",
          "At the top, we catch the first golden rays of morning light. We hold hands and breathe in the warmth. The whole valley glows with beautiful colors. It is the most peaceful feeling in the world."
        ]
      },
      {
        "id": "kids-10",
        "title": "9:00 AM: Morning Swim",
        "hour": null,
        "image": "/images/book/v1-06-morning-swim.webp",
        "paragraphs": [
          "On our walk back, we find our pond sparkling in the morning light. Geese and ducks rest on the glassy water. We tear off our clothes and dive right in!",
          "This water is so clean we can drink it while we swim! Plants keep it pure, with no chemicals needed. Fresh springs weave through every family's land, connecting us all like a river of friendship."
        ]
      },
      {
        "id": "kids-11",
        "title": "9:30 AM: Playtime",
        "hour": null,
        "image": "/images/book/v1-07-play-bear.webp",
        "paragraphs": [
          "Just then, Bear comes barreling out of the food forest and splashes into the pond beside us! Bear has been our friend since he was a tiny cub. His family shares our land, and we helped them build a cozy den for winter hibernation.",
          "My son starts giggling as Bear rushes over to lick his little face. These two are nearly inseparable, the best of friends since birth!"
        ]
      },
      {
        "id": "kids-12",
        "title": "12:00 PM: Healing Time",
        "hour": null,
        "image": "/images/book/v1-08-massage-pergola.webp",
        "paragraphs": [
          "I gather lavender, roses, and lemongrass from the shore for massage oils. A flock of geese performs acrobatics in the air before landing on the water! One gracefully trails her foot across the pond for a dozen meters. Beautiful!",
          "Giving massages is a gift. The healing energy flows through me too. In our village, we help each other using a system of gratitude tokens instead of money. Everyone has something wonderful to share!"
        ]
      },
      {
        "id": "kids-13",
        "title": "Otter Surprise",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Walking through the forest, I hear branches crunching. Three otters, no, five, come sprinting at me! They jump up at my chest, and I barely catch them as I fall over laughing. They crawl all over me, and one finds my armpit under my shirt and starts licking me!",
          "In our village, every child grows up with at least one close animal friend. Squirrels help gather chestnuts. Bears help dig and move boulders. Beavers keep our forests watered. Alpacas give us the softest, warmest wool!"
        ]
      },
      {
        "id": "kids-14",
        "title": "2:00 PM: Llama Hugs",
        "hour": null,
        "image": "/images/book/v1-09-journey-center.webp",
        "paragraphs": [
          "On my walk to the community center, I spot a llama munching on the greens of our walkway. I walk up slowly, and she lets me give her a big, soft hug. Mmm, llama hugs are SO soft! I could stay here forever.",
          "Our furry friends do all the mowing for us! We plant their favorite foods along the walkways, so they keep the paths trimmed while getting a tasty meal. No noisy lawnmowers needed!"
        ]
      },
      {
        "id": "kids-15",
        "title": "2:30 PM: Building Together",
        "hour": null,
        "image": "/images/book/v1-10-community-center.webp",
        "paragraphs": [
          "At the community center, I join the building crew! We are making EarthShips: beautiful homes built from recycled materials. Old tires become walls, and trash from the old world becomes art!",
          "This is my workout for the day: pounding tires and building homes for new families. When we are done, we all jump in the swimming hole where the otters love to play!"
        ]
      },
      {
        "id": "kids-16",
        "title": "4:30 PM: Community Feast",
        "hour": null,
        "image": "/images/book/v1-11-food-circle.webp",
        "paragraphs": [
          "Time for our community potluck! Everyone brings something delicious to share. Half the people gathered their food on the walk over, picking fresh fruits and mushrooms straight from the forest!",
          "Today's table has Chicken of the Woods skewers, dehydrated Lion's Mane crackers, and so many other amazing dishes. Before eating, we all pause together to send love and gratitude into our food."
        ]
      },
      {
        "id": "kids-17",
        "title": "5:00 PM: Family Time",
        "hour": null,
        "image": "/images/book/v1-12-play-with-son.webp",
        "paragraphs": [
          "After the feast, I swim with my wife and son in the pond. We gather food and make a stew over an open fire, eating dinner right there in the food forest with all our animal friends around us.",
          "I catch my son staring into my eyes with the biggest smile. I stare back, and I feel my own smile growing wider than ever before. My heart is so full of love. Just then, Crow swoops in and starts picking at our berry bowl!"
        ]
      },
      {
        "id": "kids-18",
        "title": "7:26 PM: Sunset Walk",
        "hour": null,
        "image": "/images/book/v1-13-sunset-climb.webp",
        "paragraphs": [
          "As the sun paints the sky orange and purple, we walk up the gentle hill gathering magenta berries for tonight's ceremony. Mountain goats watch us from a higher ridge. We wave to families ahead and exchange smiles with friends coming down, already smelling of woodsmoke and joy.",
          "At the top, we watch the last sliver of sun disappear below the horizon. The whole valley glows in soft twilight. Tonight is the full moon, and the whole village is getting ready for something magical!"
        ]
      },
      {
        "id": "kids-19",
        "title": "8:00 PM: Full Moon Fire",
        "hour": null,
        "image": "/images/book/v1-14-fire-ceremony.webp",
        "paragraphs": [
          "Every full moon, the whole village takes the day off for a big celebration! Someone passes around magic cacao balls and wild-fermented herbal potions. The fire keepers build a special fire that makes biochar, which feeds our forests while we dance!",
          "Two hundred people are dancing under the full moon and stars when suddenly someone shouts: 'STOP THE DRUMMING! Do you hear that?'"
        ]
      },
      {
        "id": "kids-20",
        "title": "The Wolves Are Calling",
        "hour": null,
        "image": "/images/book/v1-15-wolf-howl-night.webp",
        "paragraphs": [
          "Everyone holds their breath. The dance floor goes completely still. Then we hear it: the distant howl of wolves!",
          "A few people cry out in reply: 'Ow, ow, owwwwwwwww!'",
          "I take a deep breath, pulling energy from deep within the earth, and let out the biggest howl of my life: 'OW, OW, OWWWWWWWWWWWWWWW!'",
          "Hundreds of voices join together, howling at the full moon. The wolves howl back, twice as loud! Are they coming closer? The magic of this moment buzzes through every cell in my body."
        ]
      },
      {
        "id": "kids-21",
        "title": "9:30 PM: Walking Home Under the Stars",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Our little one is getting sleepy. He has been stacking rocks and giggling each time a frog jumps out! We quietly leave the celebration and walk home under the stars.",
          "On our walk, we count at least five shooting stars! Our village has no light pollution, so the night sky is breathtaking. The Milky Way stretches across the sky like a river of diamonds."
        ]
      },
      {
        "id": "kids-22",
        "title": "Goodnight, NeighborGood",
        "hour": null,
        "image": null,
        "paragraphs": [
          "Lying in bed, I think about what a wonderful day it has been. I smile as I remember my son's laughter, Bear splashing in the pond, the taste of that amazing raspberry, and the wolves howling under the full moon.",
          "Before I fall asleep, a thought pops into my head: if all the technology in the world disappeared tomorrow... would I even notice? We have everything we need right here: food, friends, family, and love.",
          "I go to sleep knowing that I am living in the real world, not staring at one of Plato's shadows.",
          "This world is not a fantasy. It is being built right now, and you are invited to help create it.",
          "Written with love by Rieki Cordon.",
          "[regencivics.earth](https://regencivics.earth)"
        ]
      }
    ],
    "wordCount": 1531
  },
  {
    "slug": "long-table",
    "volume": "Volume II",
    "title": "The Long Table at Ember Glen",
    "subtitle": "The governance story",
    "description": "How a free people decide together: thirty families whose coast has drowned ask to join, the land has room for fourteen, and no one at the table is hungry.",
    "cover": "/images/book/cover-long-table.webp",
    "status": "published",
    "spreads": [
      {
        "id": "table-1",
        "title": "The Long Table at Ember Glen",
        "hour": null,
        "image": "/images/book/cover-long-table.webp",
        "paragraphs": [
          "By Rye (Rieki) Cordon",
          "> Democracy works best when no one at the table is hungry. Give every family its own living ground - their 'space of love', our waters and nourishment met freely by the land, and you have taken fear off the table. What is left is a people who can dream, think and thrive together with open hearts and hands."
        ]
      },
      {
        "id": "table-2",
        "title": "Premise",
        "hour": null,
        "image": null,
        "paragraphs": [
          "This story is a transmission from a future, but not so distant, community - the author chose not to disclose the exact date this story takes place as they didn't want to break the future outcome and our timelines by sending this story back into the past. The author wishes his ancestors to learn from the future to help create more of these stories sooner and avoid some of the unnecessary suffering of their timeline."
        ]
      },
      {
        "id": "table-3",
        "title": "Waking in the ‘greenhouse’, first light",
        "hour": "0600",
        "image": "/images/book/ch1-dawn-waking.webp",
        "paragraphs": [
          "That morning I woke as I always did, without an alarm, to the soft symphony of songbirds and cicadas and a million other lives beckoning me into the day. For the first few years after \"The Change\" (which for you dear reader, I won't bother you with the details of) I still flinched at dawn, my body braced for a sound that never came anymore. Thirteen years was not long enough to unlearn a whole lifetime of conditioning. My son would never have to unlearn it. That was the first gratitude of most of my mornings, and I let it settle into me before I moved.",
          "He was curled between us, a 4 year old and still honored to share our bed. My wife slept with one hand open on the blanket, the way you sleep when nothing is coming for you. I lay there and let the house breathe on me. We shared our bedroom air with the greenhouse that wrapped the south wall, so waking there was like waking inside a slow green lung.",
          "As I finally got out of bed my feet were greeted by a thick layer of soft moss that thrived on the clay floors I shaped with my own hands, still holding yesterday's sun.",
          "The moss ensured our floors were always clean and soft, and gave our house an abundance of fresh air and beauty.",
          "I tell you all of this, dear reader, because the comfort of my morning start was the foundation of our political and governance system, and I did not fully understand that until the day I am about to describe. Which is what inspired me to send this story back to you.",
          "You see, the first thing I did every morning was walk our Garden, because the Garden is our foundation. Abundance is the initial condition of life on Earth.",
          "As stewards our role is to tend to that abundance. Scarcity was something engineered through generations of trauma and spread across the world at the tip of a sword and barrel.",
          "Our role is to come back to our original role and reality.",
          "It’s vital for me to remind my body of this truth every morning before my mind gets a chance to forget it."
        ]
      },
      {
        "id": "table-4",
        "title": "Breakfast under the living trellis",
        "hour": "0800",
        "image": "/images/book/ch2-garden-trellis.webp",
        "paragraphs": [
          "I took a wicker basket from the base of the stairs and stepped under the living trellis that arched over our staircase. Seven kinds of apple woven with grapes, beans, flowers and more into a kaleidoscope of color.",
          "My son followed me down and beat me to breakfast, as he ran to the first bush and stuffed a fistful of berries into his grinning mouth. Blueberry, serviceberry, and one raspberry so dark it was nearly purple, from a cross we bred ourselves over two seasons. I ate the first one right off the vine - the flavor exploded in my mouth, so intense were the flavors that it literally stopped me mid-step and I had to pause and I stood there a moment longer than a grown man needed to stand over a berry, enjoying the intense flavours and joy.",
          "Every family in our community personally stewards two hectares. A \"space of love\" we call it, in exchange for one promise made in writing to the land itself and to the NeighborGood: heal this ground, and let it meet your needs and those of the lives you tend to (the more than human world).",
          "That promise was the floor under everything. Under the floor, no one negotiated or compromised. Above it, we dialogue, we negotiate, and we collaborate and that foundation turned out to make all the difference.",
          "Crow landed on my shoulder as I walked out of my “greenhouse” (our whole house is in the greenhouse) and into my food forest outside, the way he always did, riding along to see what I would turn up. At the base of the old oak, three squirrels sat guarding a hill of acorns, waiting, I suspected, for the massage and acknowledgement of our neighbors' kids who had taught them to expect this trade.",
          "My son ran to them, laughing and giving them massages behind the ears. Twenty one animals were gifted to him at his birth, babies pulled from a fire two ridges over, a bear cub and a fawn and ducks and otters, a goose and more. They grew up as his siblings. He got more love and genuine greetings in a single morning than most people in the Before Times got in a year, and every one of them was true, because none of these creatures wanted anything from him that he was afraid to lose.",
          "I cleared a little path with my copper machete and fed the cut flora to the soil so the soil could feed the trees. That was nearly all the work a grown food forest asked of you. The rest was just harvesting and replanting your favourite seeds. I stood among chestnuts that were saplings the year we arrived and stood thirty feet tall now, and I let myself feel the thing I still had to consciously feel, because my nervous system was built in the other world. That I was safe. That the land under my house was mine to steward for my whole life and could not be taken from me for a missed payment.",
          "That every need my family had was already answered by water we guided and plants we tended and the love we shared with all the beings around us.",
          "A memory surfaced, the old one, of being made to go to work in fear so that I could eat. I shuddered. I closed my eyes and breathed it out, slow, the way I had learned to. It still lived in me. It needed a breath now and again to find its way out.",
          "Then the radio on my hip crackled with Maren's voice, who’s this season's rotating governance steward. \"We have a live one at the food circle today,\" she said. \"A petition off the coast. Thirty families from the drowned Outer Banks, asking to join us. It puts us over the cap. Come fed and come rested, love.\"",
          "I stood very still. And I felt it, unmistakable, the cold thing tightening under my ribs, a whisper that was never mine and had never once served me: ‘there will not be enough.’ Thirty families. Our agreements capped Ember Glen at 144 households, and we sat at 130. The cap was the honest carrying capacity of that watershed set by one of our founders and seasoned ecologist. This wasn’t just a nice number, though it is also that, this is a number we came to as we continue to measure our capacity across our thirteen years together.",
          "I noticed the fear. That was the whole practice of my generation, the bridge generation. We could not always stop the old reflexes from firing. Our task is to notice their fire, and decline to speak and act from them.",
          "I keyed the radio. \"Rivers' family will be there, Maren.\"",
          "I smile as I hear the voices and names of my friends verifying their attendance over the radio. We don’t need to do this, as we have digital systems to track our attendance, but this is just something we started doing lately, a nice ritual to hear each other's voices before we dialogue on an urgent matter.",
          "---",
          "I walked to the community center through the food forest, the long way, because I wanted to walk. On the path I passed our morning Learning Journey, thirty humans from five years old to seventy moving slowly through the trees, our take on school where we enjoy plenty of time observing the dynamic world around us, which was really just a lifelong walk we all went on together and dialogue on what we see. A boy rode past on an alpaca. Three otters came crashing out of the bushes and knocked into me gracefully, knocking me into the tall grasses as I laughed.",
          "These Otters have become my dear friends and allies and have taught me so much about water, currents, and how the health of the creeks and rivers affects the health of the whole world. I could write a whole book on the wisdom of the Otters - maybe a future transmission back…",
          "Near the community center I nearly ran straight into an old friend. I saw her face, and the shirt she was wearing, and my mind flew back ten years to this exact spot. We were three years into the project then, still figuring out our agreements, and she had stood right here with her face tight and furious because the Fox that shared my land had killed one of her chickens in the night. She had wanted justice.",
          "That morning 10 years ago was the seed of our recently remade Governance Circle. We had no shared agreement yet on how we lived alongside the more than human world, and her grief and her anger made us build one, together. The whole village turned the question in the light until we found a way of living that Chickens and Fox could both thrive. We did not call that ‘conflict resolution’. We called it ‘conflict evolution’, because we were never trying to make the tension disappear, only to let it grow us and evolve our systems into healthier wholes.",
          "\"It was ten years ago,\" I blurted, grinning, \"when I met you right here, screaming at me about Fox.\"",
          "\"Wow.\" She stopped mid step and let the memory wash over her, and then she laughed from her belly. \"We have been through some things, eh?\" She stepped in for a long hug, and we breathed together, because we all knew by then that the longer hugs poured more of the love cocktail (oxytocin, serotonin, names to chemicals we used to give to try and understand this magic) through the blood, so we hugged long and we hugged often."
        ]
      },
      {
        "id": "table-5",
        "title": "The Game Board: everything the village holds, visible to everyone",
        "hour": "1100",
        "image": "/images/book/ch3-game-board.webp",
        "paragraphs": [
          "Inside the center, under the vaulted circular roof, I stopped at the Game Board, the big touchscreen that ran the software we used to coordinate ourselves. I should tell you plainly how we governed, because it is the part my ancestors would find hardest to believe.",
          "Everything was transparent. Every shared resource the community held, every proposal, every role, visible to every Neighbor, all the time.",
          "We learned that lesson from watching the old communities die. Again and again, the ones that failed were the ones where power and money pooled up in one person or one small circle, and the pooling always rotted them from the inside. So we made concentration impossible to hide. The tools existed for exactly two reasons: to coordinate us with less effort, and to govern our shared resources in the open, directly, by all of us.",
          "In the early years we did much of our deciding right here, asynchronously, whenever a person was awake and clear and inspired to think they could pull out their phone or laptop and participate. Here all voices were equal and no-one could out talk or shout out anyone else as we set caps for how many characters and responses you could make. Which caused us all to learn how to be incredibly thoughtful and concise with our language.",
          "The tools were a real gift then, when we were still strangers learning to trust one another. Especially since we did not consciously choose our neighbours the crises did. The loud ones, the fast ones, the ones who used to talk over the quiet in a crowded room, were balanced out in the moderation of our written space, and a shy grandmother and a booming teenager each got the same patient screen and the same unhurried hours to shape a proposal.",
          "The tools helped us find our way to consensus while we were still learning how to find it in one another. We still reached for them when a question was triggering or the whole valley could not gather. But over thirteen years of living side by side we had come to love each other's company, and so more and more, for the things that mattered most, we chose to gather at the table, around a fire or over a meal. The screens never failed us and are still something we require. But with the training those tools gave us we now prefer to be in the room together.",
          "I saw a proposal marked completed, the commercial kitchen by the lake, and I made a note to go verify the work with my own eyes before I gave it my consent or feedback, the way we all did. Then I saw the one Maren had called about, flagged for the food circle that night.",
          "I took a deep breath then signed myself up for two hours of tire pounding on the EarthShip build, because my body thought more clearly when it was well worked and my fear had less power over me when my hands were full."
        ]
      },
      {
        "id": "table-6",
        "title": "Pounding tires for a home no one has met yet",
        "hour": "1400",
        "image": "/images/book/ch4-earthship-build.webp",
        "paragraphs": [
          "At the build I pounded old tires full of earth, walls for a home that some family who’d not yet arrived would one day wake up inside. Sweat is a good confessor. Beside me worked Tomas, who stood at the first food circle thirteen years ago, when there were twelve families and a great deal of tender dialogue and no idea whether any of it would hold.",
          "I told him about the cold thing under my ribs, the whisper of not enough. He did not laugh at me, which was one of the reasons I loved him.",
          "\"You remember the story Djembe carries,\" he said. \"The Siberian one.\"",
          "I did. Djembe had brought it into the NeighborGood the way climate refugees carry seeds, wrapped and precious. There was a woman, the story goes, named Anastasia, who lived alone in the taiga in a lineage older than any empire. Her people, she said, had kept the peace for tens of thousands of years. They were no different or better than us. What they had was this. Every single family held its own domain of living land, a hectare of tended forest and garden and spring-fed creek that met every need a human body has, freely, through the intelligence of a living system that asked only to be loved and left whole. A people fed like that cannot be ruled by hunger. And a people who cannot be ruled by hunger cannot, in the end, be ruled at all. You can only dominate the frightened.",
          "\"Every empire in the books ran on the same fuel,\" Tomas said, driving his tamper down. \"Make a person's fruit depend on a person's obedience. Anastasia's people simply never handed anyone that power. And neither will we.\" He wiped his face and grinned at me. \"So when you feel the cold thing, brother, remember it is a memory of a world that put their power in someone else's hand. It is not news about this one.\"",
          "There is a name for what we were building at that first food circle, and what we built every time we gathered. The old public health people had it, back before the Change, when they were trying to measure why some places thrived while others only survived. They called it “civic muscle”. It really is a muscle. You do not inherit it. You build it the only way a muscle is ever built, by using it, at a Long Table, over and over, through thirteen unglamorous years.",
          "The first years were exhausting, I’m not going to lie or sugar coat the truth. But once this muscle got strong - we found we could lift things we never thought possible."
        ]
      },
      {
        "id": "table-7",
        "title": "The lodge: how we arrived at the Table already forgiven",
        "hour": "1730",
        "image": "/images/book/ch5-sweat-lodge.webp",
        "paragraphs": [
          "Before the food circle, on the days we carried something heavy, we sweat.",
          "I walked down to the lodge from the build site with a handful of the crew, our bodies already loose and aching from the work. The sweat lodge sat low by the water, a dome of bent saplings under heavy blankets, over a pit of stones that had been heated by fire since noon.",
          "We now call the Sweat Lodge a governance technology.",
          "The old world kept its spiritual cleansing and its decision making in separate buildings, the lodge or the church on one side and the council chamber on the other, and I have come to think that was one of its deep mistakes. We put them back together (though with a different take on the meaning and structure of “church”).",
          "You cannot carry the day's small resentments into a choice that will shape a hundred lives. So we sweated them out first. We crawled in, and someone poured water over the glowing stones, and the dark bloomed with steam, and we prayed and we sang and we sat in the heat until whatever we had been holding loosened its grip on us. A man beside me wept about a thing that had nothing to do with the petition, and we held him in the dark, and it moved through him and was gone. By the time we ducked back out into the cool evening, wrung out and clear, none of us was quite the same person who had crawled in. We were cleaner. We were closer. We were ready.",
          "This is a piece the old world never counted. A people has to tend the water of its own heart and mind, together, or all the abundance on Earth still gets spent on old grudges. We sweated, we sat in Circles, we sang and grieved and celebrated through the Seasonal turning of the year, and every one of those was also how we stayed a people who could decide well together.",
          "We ate and we decided at the same long table, and that was not an accident either. In the old world the people who made the decisions never had to look in the eyes of the people the decisions fell upon. With us, the family you might be tempted to turn away was passing you a bowl of fresh salad. And we always feasted before we chose. That was a rule older than our written agreements. We never took up a heavy question on an empty stomach or a tired heart. We ate first, together, until the last person was full and warm and glad to be alive, and only then, our bellies satisfied and our blood sweetened with good food and easy laughter, did we turn to the hard thing. We learned it the plain way. A hungry circle makes frightened choices, and a full one can afford to be kind, so we always infused love right into our meals.",
          "The Long Table ran the length of the pavilion, under a molded roof of hemp and ceramic that cleaned the air as we breathed it. By the time I arrived it was crowded with the day's gifts, food no one was assigned to bring and everyone brought, Chicken of the Woods on skewers, crackers dried from Lion's Mane, mounds of salads and a stew someone had been tending since morning and baskets full of fruits of every kind. Hundreds of us paused and went quiet over the food together for a moment, sending our gratitude into it. We ate until we were full and loose, the way we always did first. Only after the energy shifted to completion did Maren stand, and the room settled into its own soft order, the attentive hush of people who had done this a thousand times and still held it sacred."
        ]
      },
      {
        "id": "table-8",
        "title": "Hundreds deciding together, after the feast",
        "hour": "1930",
        "image": "/images/book/ch6-assembly-decision.webp",
        "paragraphs": [
          "There was no seat at the head of the Long Table. The role of holding the circle rotated by season, chosen partly by lot and partly by who carried the gift for it, because we learned early that whoever keeps the gavel too long begins to mistake the gavel for the truth. Maren held it that night. She would not hold it the next spring.",
          "\"You all know the petition,\" she said. \"Thirty households, the Hatteras families, their homes underwater. They have asked to join Ember Glen. Our agreements cap us at 144 households, for reasons every one of us has walked the watershed and confirmed with our own feet. So the question in front of us is not whether these are good people or would fit into our culture. It is whether we can say yes without breaking the promise to our land that lets us say anything at all.\" Then she sat down, which was the other thing about holding the circle with us. You frame the question, and then you get small.",
          "An elder named Priya offered the first words, because she asked to and no one carried a stronger claim. She had modeled this watershed for a decade and had made the original assessments on carrying capacity. Her role was to simply lay the numbers on the table like tools. Thirty families would draw the springs past their recharge in a dry year. Thirty families would displace more of our non-human friends to make room for them. The numbers were close, and we might not have enough food to stay in abundance while we waited for additional food forest systems to mature. \"I am not afraid of these people,\" she said, and I believed her, because none of us ate from fear anymore. \"I am afraid of lying to them. If we welcome them in and cannot hold them, we have not saved thirty families. We have drowned one hundred and sixty.\" She sat.",
          "A young father named Idris rose to answer her, his hands shaking with the moral weight of the thing. \"Every one of us was let in, I remember being told that we might not be able to fully feed my family\" he said. \"Djembe was let in with nothing but her hands. I was let in when I was nothing. The water is at their door. If the answer a free people gives to that is we are full, then we have simply rebuilt the old world with prettier houses.\" He looked down the length of the table at the Hatteras delegate, a weathered woman named Cass who had traveled far to hear her family's fate spoken to her face, which was the only way we allowed fate to be spoken. \"I will not say we are full to her. I would sooner strain the springs.\"",
          "And there it was, the honest tension, the kind with no clean answer. Even after a decade of building a better world It still hands you hard choices, every single season. That hasn’t gone away. What it did take away is the excessive fear that used to make us answer them so badly.",
          "Before we continue my dear reader and ancestor; let me be truthful about my own smallness in that room. Earlier in the day I had failed to keep a commitment, a small one, a delivery I had promised the kitchen circle and let slip because I was up in my own head about the cold feeling under my ribs. Someone named it to me earlier at the table, gently, the way we named these things, so that a small failure stayed small instead of festering into a large one. I owned it. I made it right. There was no punishment in it, only repair.",
          "I tell you this because I do not want you imagining we created a perfect utopia. We did not and we don’t expect to. We became a people who can hear you let me down without hearing you are worthless, and that, it turns out, is most of what a democracy needs to survive contact with actual human beings. It’s one of the main messages I would like to convey in this transmission.",
          "That the transition will be rough and there is no utopia awaiting us.",
          "The circle went the way our circles always went, a slow turning of the one thing in the light until every face who had wisdom to bring had a chance to. Cass spoke for her people, the fear in her voice was palpable, you could tell she comes from a place that had been steeped and governed by fear. Something I could tell many of my neighbours noticed and I’m sure were thinking as I was that this would be one of the first things we’d have to address if they joined us.",
          "The healer among us, who once worked in an old world emergency room, spoke about the difference between saving a life, stabilizing one, and letting someone pass gracefully and how the latter is almost always the more loving act.",
          "A teenager, who under our agreements held exactly the same standing at that table as Priya did, asked why the question had only two answers?",
          "That was the crack we were all looking for - where the light finally came through. We’ve been finding it’s more often a child than an elder that is able to offer the most profound reframes we need.",
          "Because the question only wore two faces as long as we let it. In or out. Full or not full. But there was a third shape none of us had said out loud yet, and the moment the child asked, it was suddenly the only shape in the room.",
          "Here is the thing you have to understand, my reader. For the first twelve years, there was no surplus to give. There was never waste. Everything the land offered had a home and was claimed. We ate it fresh, we canned and fermented and dried the rest for the winter, and what remained we sold for the little empire currency we still needed and for trade with the world beyond our ridges. The land was generous from the start, and every ounce of that generosity had a purpose. But it was accounted for. Every family grew close to what it needed and what it had promised, and the ledgers balanced. Barely.",
          "Then something shifted about two years ago. The nut and fruit trees crossed a threshold together, the way a whole forest turns all at once after a long slow while, and for the first time in our history the land began handing us much more than all of that combined. More than we could eat, more than we could put up for winter, more than the wild animals were consuming, more than we had anywhere to sell. For the first time in our time here we saw fruits and nuts rotting on the ground (though this still feeds the soil!)",
          "A true surplus, over and above every promise already kept, spoken for by no one but the soil.",
          "We had never had that before. And it turned out we had been growing it, without knowing, for exactly this night. In all things on our journey this had been the perfect timing.",
          "Maren digested the dialogue and offered a cohesive proposal to the group.",
          "The proposal: we could welcome the Hatteras families in, all thirty of them, this very season. They would double up on the fourteen open sites and share homes with families who offer, tight and temporary, more people than the land was built to carry for the long run and nowhere near more than we could hold for a season or two. Every household with a surplus, which by now was very nearly every household, could give a portion of it to feed and outfit the newcomers through the crossing. And we could sow the seeds of a whole new village, two ridges north, room enough for another 200+ families, so the crowding had a horizon and an end.",
          "After the proposal was clear Priya named the hardest condition, and she was right to. The doubling up had to stay light enough on the springs to sit inside their recharge, measured moon to moon, and the new village had to break ground this season, not next, so the strain stayed temporary and never hardened into the permanent overdraw she feared. We agreed. Cass named hers. Her people would not arrive as mouths only. They would double up gladly, work the builds, pour their own hands into the village that would one day be their home. We agreed. Idris named his. After a round of asking for any more conditions and we had a proposal we could all get behind.",
          "We agreed.",
          "And then came the part I will carry with me for the rest of my life. The sharing of the surplus was nothing Maren had to talk anyone into. It moved through the circle like the weather. One family said they would give a fifth of their harvest, and then a neighbor said a quarter, and then old Priya, who had spent the whole night counting reasons for care, said quietly that her household would give half, because care was owed to the watershed and not withheld from the people, and she had let herself confuse the two for a moment. By the time it came all the way around the table, every family had named what it would share, and not one of them had been asked twice. Three years we had held a surplus that was feeding the wilds. That night it would shift towards a village in need. That is what consensus meant among us. Every voice got heard, no one got strong armed, and then the whole body moved together as one.",
          "One thing to note for you reader: Our table is recorded and automatically transcribed and issued as tasks and quests in our governance system. So the conversations and agreements made here are easy to follow up on, track, account and ensure the success of.",
          "When it came my turn, I found the cold feeling under my ribs had gone somewhere I could no longer locate. I sat with that. And then I understood that no one had talked it out of me. It had simply had nothing left to feed on. There was no scarcity in that room for it to eat. Every person at that table had woken that morning already fed, already housed, already held by the land, and so not a single one of us was defending our own survival. We had just learned we were not even defending our surplus. We were free to spend the whole day's wisdom on the real question, which was how to widen the circle without breaking it. That is a question only the unafraid can afford to ask.",
          "I gave my consent. And I felt the old reflex loosen another notch, the way it does when you catch it in the act and choose otherwise, surrounded by people choosing otherwise too.",
          "This is the thing I most want the old world to hear, if you are willing to listen.",
          "We did not get wiser than our grandparents. We got unafraid, and it turned out the wisdom had been waiting under that fear the whole time.",
          "Feed people first. Give them ground that cannot be taken and a living system that meets their needs out of its own abundance, and their politics stop being a fight over the lifeboat. Only then does a vote come from somewhere clean. That is what enough does to a people. It makes the open hand the easy one. Democracy was never our problem - our system of meeting our needs in relation to the rest of life was the foundations we had broken and needed to repair first.",
          "But the land alone does not finish the work, and I have to be honest about that. It will grow your food and clean your water and bring the wild back to your door. It cannot grow belonging, or that civic muscle I told you about, the felt sense that your voice moves things.",
          "No spring pours those out. No food forest grows agency on its branches. Those we practice into being, at the Table, in the lodge, in the ten thousand small repairs of one another, which is why we kept gathering even when there was nothing urgent to decide. The land makes democracy possible, and the practice is what keeps it alive.",
          "---",
          "The rest of the day was ordinary, which is another way of saying it was the reward.",
          "Golden hour came and lit the whole valley the color of the inside of a peach. I swam with my wife and my son in the pond that the plants kept clean, and we drank the water while we swam, which still feels to me like the plainest luxury there is to know the water I swim in is clean enough to drink. We gathered forest food and made a stew over an open fire and ate it right there among the trees, the animals moving easily around us, unafraid, because we had stopped hunting a decade before and they had noticed. The more you stop taking, our herbalists say, the more the world comes to you.",
          "I lay back on the moss and my son lay down facing me, and we looked at each other for a long time, the way only very small children and very unhurried adults still can. His eyes were the blue of the deep end of the pond. My pulse slowed until I could not feel where I ended. Then Crow dropped alongside our berry bowl and helped himself, and we both cracked up laughing."
        ]
      },
      {
        "id": "table-9",
        "title": "The wolves answer from the ridge",
        "hour": "2100",
        "image": "/images/book/ch7-fire-wolf-howl.webp",
        "paragraphs": [
          "Every full moon the whole village builds a fire big enough to be seen from the far ridge. That night the fire carried a second reason. We would not name the new village until the next moon, but we danced for it early, because you do not wait to celebrate the widening of the circle.",
          "The Fire Keepers built the blaze the way we built them by then, banked to make biochar and little smoke, so the same fire that warmed us also fed the soil, the way the old Amazonian stewards made their “black earth”. Someone came around with cacao balls and a wild fermented cup that was like wine if wine were also medicine. I sent them a few Gratitude tokens from my phone, three taps, and then the device went back in my pocket where it belonged as I enjoyed these delicious treats.",
          "Across the fire danced Djembe, who had crossed an ocean and a collapse to set Anastasia's story down in the middle of us like a seed, and who tonight moved like a woman whose whole life had been one long dialogue insisting this was possible, and who had just, at the Long Table, heard the entire village answer her yes one more time.",
          "Two hundred of us were dancing, then more, when someone shouted for the drums to stop.",
          "We stopped. Four hundred people went still under a sky spilling stars, and into that stillness came the sound. Far off, up toward the fire scarred ridges to the north, where in the future there would be another NeighbourGood that did not yet know its own name. Wolves. A pack we had heard only once before, last moon, a species written off from this land a human lifetime ago and now, apparently, updating the record.",
          "They howled, and a few of us howled back, and then nearly all of us did!",
          "I brought my awareness down into my bare feet on the warm soil and I imagined a thread of light rising from the center of the Earth up through my chest and into my lungs, and I pulled the sound up from somewhere older than me, and I let it go. Hundreds of human voices in resonance went up to the moon to meet the wolves. They answered, twice as loud. Coming closer, or only growing bolder, no one could say. We stood inside our own resonance and the wolves stood inside theirs, and for one long moment there was no line between the village and the wild that had come back to meet it. This is what we chose today, I thought, my whole body ringing.",
          "We chose to be a people the wolves would return to. We chose to be a people who make room for life."
        ]
      },
      {
        "id": "table-10",
        "title": "Walking home under a sky with no light to spoil it",
        "hour": "2230",
        "image": "/images/book/ch8-walking-home.webp",
        "paragraphs": [
          "We walked home under a sky with no light to spoil it, counting shooting stars, 3 before we reached our door, my son already heavy and warm and asleep against my shoulder.",
          "---",
          "My wife and I lay in the dark and did the small tender accounting of the day that people who love each other do. And then, the way my mind wandered at the edge of sleep, an old thought floated up.",
          "If a solar flare tomorrow took every device and machine we owned, would I even grieve it?",
          "I looked at the day honestly. I had touched a device maybe ten times, to send Gratitude, to answer the radio, to hear my wife's voice, to check on a few governance updates. The flare could take all these and my life would not lose its center. We would gather at the amphitheater the next morning and hold the Long Table in the open air, and the truth is it might even be better that way... The decisions were never in the machines. The machines only made them a little faster. A little less tedious and more organised.",
          "The decisions have always lived in the plain fact that 400 fed and grounded people can look a hard choice in the face and answer it from abundance rather than fear. Take the tools and democracy stays. We never built it on dependence or on hunger, and that is why it will outlast the tools, the way it outlasted the empires, the way, Anastasia's people say, it can outlast ten thousand years.",
          "We were not finished, in case any of this reads to you like a finished thing. The springs would be tested by a dry year we had not yet met. The new village would have a hundred tender circles we could not yet imagine. Fire still rages across the land a few ridges over.",
          "My own fear would rise again at some dawn, and I would have to notice it again, and choose again. No one handed us a finished utopia. What we had was a practice that continued, a little better than yesterday, a little short of tomorrow, made by hands that were still learning, on ground that was still healing, by a people who decided the one thing worth deciding first: that no one at the table would ever again have to be afraid.",
          "That is the whole of it, dear reader. Feed yourself first - with real and nourishing food. Give yourself a ground that’s truly yours to steward. The rest, the freedom and the wisdom and the wolves coming home, follows the way the morning follows the birds.",
          "This world is still being built, that very night, two ridges to the north, and everywhere that someone is willing to hand another family a floor they cannot fall through.",
          "You are invited to help build it. Today, in your timeline.",
          "---",
          "Written by Rieki Cordon. Learn more at multiplayer.earth and [regencivics.earth](https://regencivics.earth)"
        ]
      }
    ],
    "wordCount": 6669
  }
];

export function getEdition(slug: string): BookEdition | undefined {
  return editions.find((e) => e.slug === slug);
}

/** Reading time in minutes at a gentle 200 wpm. */
export function readingMinutes(edition: BookEdition): number {
  return Math.max(1, Math.ceil(edition.wordCount / 200));
}
