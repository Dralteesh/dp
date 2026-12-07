import { memo } from "react";
import Svg, { Ellipse, Line, Path } from "react-native-svg";
import { CHARACTER_PARTS } from "./CharacterArt";

/**
 * الشخصية بحسب الطقس: مظلة (مطر) أو وشاح (برد). الجسم الكامل `fullBody` على لوحته الأصلية 51500×72800،
 * وإطار العرض موسَّع للأعلى واليمين ليتّسع لقبّة المظلة. الأشكال المضافة بإحداثيات اللوحة نفسها
 * (الرقبة x 22706–27347، y 26811–29039؛ اليد L عند ≈ (38800, 46500)). موضعها تقديري: اضبطها بصريًا.
 */
export type WeatherGear = "umbrella" | "scarf" | "none";

const VB = { x: 5000, y: -14500, w: 54000, h: 84000 };
const RED = "#E11D48";
const RED_DARK = "#BE123C";
const BLUE = "#2F6FDE";
const BLUE_DARK = "#1E4DB7";

export const CharacterWeather = memo(function CharacterWeather({ width, gear }: { width: number; gear: WeatherGear }) {
  const s = width / VB.w;
  const body = CHARACTER_PARTS.fullBody;
  return (
    <Svg pointerEvents="none" width={width} height={VB.h * s} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}>
      {body.shapes.map(([fill, d], i) => (
        <Path key={i} d={d} fill={fill} fillRule="evenodd" />
      ))}
      {gear === "scarf" ? (
        <>
          <Path d="M26700 29000Q28000 33500 27200 37200L24700 36600Q25500 33000 24900 29200Z" fill={RED} />
          <Path d="M25300 34200L27500 34700M25400 35600L27300 36000" stroke={RED_DARK} strokeWidth={500} strokeLinecap="round" />
          <Ellipse cx={25030} cy={28300} rx={3900} ry={1500} fill={RED} />
          <Path d="M21600 28000Q25030 29700 28460 28000" stroke={RED_DARK} strokeWidth={500} fill="none" strokeLinecap="round" />
        </>
      ) : null}
      {gear === "umbrella" ? (
        <>
          <Path d="M19000 -2000Q38000 -25000 57000 -2000Q52250 -5200 47500 -2000Q42750 -5200 38000 -2000Q33250 -5200 28500 -2000Q23750 -5200 19000 -2000Z" fill={BLUE} />
          <Path d="M38000 -2000Q30000 -9000 28500 -2000ZM38000 -2000Q46000 -9000 47500 -2000Z" fill={BLUE_DARK} />
          <Line x1={38000} y1={-13500} x2={38000} y2={-14300} stroke="#374151" strokeWidth={600} strokeLinecap="round" />
          <Line x1={38000} y1={-2000} x2={38800} y2={46500} stroke="#374151" strokeWidth={700} strokeLinecap="round" />
          <Ellipse cx={9000} cy={8000} rx={450} ry={950} fill="#8ACEE5" />
          <Ellipse cx={13500} cy={20000} rx={450} ry={950} fill="#8ACEE5" />
          <Ellipse cx={7500} cy={32000} rx={450} ry={950} fill="#8ACEE5" />
          <Ellipse cx={14500} cy={44000} rx={450} ry={950} fill="#8ACEE5" />
        </>
      ) : null}
    </Svg>
  );
});
