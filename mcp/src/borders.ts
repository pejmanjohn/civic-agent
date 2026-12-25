/** The Census Bureau counts every year inside today's borders. Where a place had over a quarter more or fewer people at the time,
    a note says so, and its money of that year isn't divided by residents: Stacy, Minnesota had 1,700 people in 2023, and 4,348 lived
    inside its borders of today. The rule of closest_count in engine/national.py. */
export const sameBorders = (place: string, period: string) =>
  `NOT EXISTS (SELECT 1 FROM notes b WHERE b.place=${place} AND b.period=${period} AND b.kind='restated'
    AND b.measure=(SELECT pk FROM measures WHERE id='us/about-population/population'))`;
