'use strict';
/* GPAandGrade calculator engines. Pure maths first, DOM wiring second. */

function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }
/* Central range check. max may be null where bonus/extra credit can pass
   100 (e.g. 42/40 points, a current grade above 100); callers pass a real
   max where the value is capped (weights, targets, GPA, ACT, ...). */
function inRange(x, min, max) { return isFinite(x) && x >= min && (max == null || x <= max); }
function fixedHalfUp(n, d) { var p=Math.pow(10,d); var r=Math.round((Math.abs(n)+1e-9)*p)/p; return (n<0?-r:r).toFixed(d); }
function fmt(n, d) { if (!isFinite(n)) return '–'; var t=fixedHalfUp(n, d == null ? 2 : d); return t.indexOf('.')>-1 ? t.replace(/0+$/,'').replace(/\.$/,'') : t; }

function letterFor(p) {
  if (!isFinite(p)) return '–';
  var scale = [[97,'A+'],[93,'A'],[90,'A-'],[87,'B+'],[83,'B'],[80,'B-'],[77,'C+'],[73,'C'],[70,'C-'],[67,'D+'],[63,'D'],[60,'D-'],[0,'F']];
  for (var i = 0; i < scale.length; i++) if (p >= scale[i][0]) return scale[i][1];
  return 'F';
}
var GRADE_POINTS = {'A+':4.0,'A':4.0,'A-':3.7,'B+':3.3,'B':3.0,'B-':2.7,'C+':2.3,'C':2.0,'C-':1.7,'D+':1.3,'D':1.0,'D-':0.7,'F':0.0};
function pointsForPercent(p) { return GRADE_POINTS[letterFor(p)]; }

function weightedAverage(rows) {
  var sw = 0, s = 0, invalid = false;
  rows.forEach(function (r) {
    if ((isFinite(r.grade) && r.grade < 0) || (isFinite(r.weight) && !inRange(r.weight, 0, 100))) invalid = true;
    else if (isFinite(r.grade) && isFinite(r.weight) && r.weight > 0) { s += r.grade * r.weight; sw += r.weight; }
  });
  return !invalid && sw > 0 ? { average: s / sw, totalWeight: sw } : null;
}
function simpleAverage(values) {
  if (values.some(function (x) { return isFinite(x) && x < 0; })) return null;
  var v = values.filter(isFinite);
  return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null;
}
/* Grade needed on a remaining assessment worth weight% to reach desired overall. */
function gradeNeeded(current, desired, weight) {
  if (!inRange(current, 0, null) || !inRange(desired, 0, 100) || !inRange(weight, 0, 100) || weight <= 0) return null;
  return (desired - current * (100 - weight) / 100) / (weight / 100);
}
function projectedGrade(current, remainingWeight, remainingScore) {
  if (!inRange(current, 0, null) || !inRange(remainingWeight, 0, 100) || !inRange(remainingScore, 0, null)) return null;
  return current * (100 - remainingWeight) / 100 + remainingScore * remainingWeight / 100;
}
var LETTER_MIDPOINT = {'A+':98.5,'A':95,'A-':91.5,'B+':88.5,'B':85,'B-':81.5,'C+':78.5,'C':75,'C-':71.5,'D+':68.5,'D':65,'D-':61.5,'F':30};
function gradeValue(v) {
  if (typeof v === 'string') { var t=v.trim().toUpperCase(); if (LETTER_MIDPOINT.hasOwnProperty(t)) return LETTER_MIDPOINT[t]; }
  return num(v);
}
function letterForFloors(p, floors) {
  if (!isFinite(p)) return '–';
  var f = floors || [90,80,70,60], letters=['A','B','C','D'];
  for (var i=0;i<4;i++) if (p >= f[i]) return letters[i];
  return 'F';
}
/* Homepage grade calculator: weighted (mixed % + letter) / points / letter modes + target planner. */
function homeGradeCalc(rows, mode, target, remainingWeight, whatIfScore) {
  if (isFinite(target) && !inRange(target, 0, 100)) return null;
  if (isFinite(remainingWeight) && !inRange(remainingWeight, 0, 100)) return null;
  if (isFinite(whatIfScore) && whatIfScore < 0) return null;
  var earned=0, possible=0, weighted=0, weights=0, contributions=[], invalid=false;
  rows.forEach(function(r){
    var a=gradeValue(r.grade), b=num(r.weight);
    if ((isFinite(a) && a < 0) || (isFinite(b) && (b < 0 || (mode !== 'points' && b > 100)))) { invalid = true; return; }
    if (!isFinite(a) || !isFinite(b) || b<=0) return;
    if (mode==='points') { earned+=a; possible+=b; contributions.push({name:r.name||'', value:a/b*100, share:b}); }
    else { weighted+=a*b; weights+=b; contributions.push({name:r.name||'', value:a, share:b, points:a*b/100}); }
  });
  if (invalid) return null;
  var average = mode==='points' ? percentOf(earned,possible) : (weights>0 ? weighted/weights : null);
  if (average==null) return null;
  var out={average:average, letter:letterFor(average), totalWeight:weights, earned:earned, possible:possible, contributions:contributions};
  if (mode!=='points') {
    var remaining=isFinite(remainingWeight)&&remainingWeight>0?remainingWeight:Math.max(0,100-weights);
    out.remainingWeight=remaining;
    if (isFinite(target)&&remaining>0) out.needed=(target-average*weights/100)/(remaining/100);
    if (isFinite(whatIfScore)&&remaining>0) out.projected=(average*weights+whatIfScore*remaining)/(weights+remaining);
  }
  return out;
}

/* Final grade calculator: needed score, verdict, floor/ceiling, every letter,
   what-if scenarios, pass line. Needed shown rounded UP to 1 decimal. */
function ceil1(x) { return Math.ceil(x * 10 - 1e-9) / 10; }
var LETTER_FLOORS = [['A+',97],['A',93],['A-',90],['B+',87],['B',83],['B-',80],['C+',77],['C',73],['C-',70],['D+',67],['D',63],['D-',60]];
function finalGradeCalc(current, target, weight, opts) {
  opts = opts || {};
  if (!inRange(current, 0, null) || !inRange(target, 0, 100) || !inRange(weight, 0, 100) || weight <= 0) return null;
  if (isFinite(opts.expected) && opts.expected < 0) return null;
  if (isFinite(opts.passGrade) && !inRange(opts.passGrade, 0, 100)) return null;
  if (isFinite(opts.mustPass) && !inRange(opts.mustPass, 0, 100)) return null;
  var w = weight / 100, banked = current * (1 - w);
  var neededRaw = (target - banked) / w;
  var floor = banked, ceiling = banked + weight;
  var verdict = neededRaw <= 0 ? 'Already secured' : neededRaw > 100 ? 'Out of reach' : 'Reachable';
  var passGrade = isFinite(opts.passGrade) ? opts.passGrade : 60;
  var letters = LETTER_FLOORS.map(function (lf) {
    var n = (lf[1] - banked) / w;
    return { letter: lf[0], floor: lf[1], needed: n, secured: n <= 0, out: n > 100 };
  });
  var scenarios = [0, 50, 60, 70, 80, 90, 100].map(function (score) {
    return { score: score, course: banked + score * w };
  });
  var nextDown = null;
  for (var i = 0; i < letters.length; i++) if (!letters[i].out) { nextDown = letters[i]; break; }
  var mustPass = isFinite(opts.mustPass) && opts.mustPass > 0 ? opts.mustPass : null;
  return { banked: banked, neededRaw: neededRaw, needed: ceil1(Math.max(0, neededRaw)),
    verdict: verdict, floor: floor, ceiling: ceiling, passGrade: passGrade,
    passNeeded: (passGrade - banked) / w, keepGrade: current, letters: letters,
    scenarios: scenarios, nextDown: nextDown, mustPass: mustPass,
    effectiveNeeded: mustPass == null ? neededRaw : Math.max(neededRaw, mustPass),
    expectedCourse: isFinite(opts.expected) ? banked + opts.expected * w : null };
}
/* Final counts as extra tests inside a tests category. */
function countsAsTestNeeded(current, target, testsAverage, testsWeight, testsTaken, countsAs) {
  if (!inRange(current, 0, null) || !inRange(target, 0, 100) || !inRange(testsAverage, 0, null)) return null;
  if (!inRange(testsWeight, 0, 100) || testsWeight <= 0 || !inRange(testsTaken, 0, null) || !inRange(countsAs, 0, null) || countsAs <= 0) return null;
  var share = testsWeight * countsAs / (testsTaken + countsAs) / 100;
  return share > 0 ? testsAverage + (target - current) / share : null;
}
/* Final replaces the lowest test (testsWeight is % of the pre-final grade). */
function replaceLowestNeeded(current, target, weight, testsWeight, testCount, lowest) {
  if (!inRange(current, 0, null) || !inRange(target, 0, 100) || !inRange(lowest, 0, null)) return null;
  if (!inRange(weight, 0, 100) || weight <= 0 || !inRange(testsWeight, 0, 100) || testsWeight <= 0 || !inRange(testCount, 0, null) || testCount <= 0) return null;
  var w = weight / 100, k = (testsWeight / 100) * (1 - w) / testCount;
  return (target - current * (1 - w) + k * lowest) / (w + k);
}
/* Points-based class: points still needed on the final. */
function pointsFinalNeeded(earned, finalPoints, totalPoints, target) {
  if (!inRange(earned, 0, null) || !inRange(target, 0, 100)) return null;
  if (!inRange(finalPoints, 0, null) || !inRange(totalPoints, 0, null) || finalPoints <= 0 || totalPoints <= 0 || finalPoints > totalPoints) return null;
  var pts = target / 100 * totalPoints - earned;
  return { points: pts, percent: pts / finalPoints * 100, weight: finalPoints / totalPoints * 100 };
}


/* Easy grader: wrong/correct count, plain/plus-minus/7-point/custom scales. */
function letterForScale(pct, scale, custom) {
  if (!isFinite(pct)) return '–';
  if (scale === 'plusminus') return letterFor(pct);
  var rows = scale === 'seven' ? [[93,'A'],[85,'B'],[77,'C'],[70,'D']]
    : scale === 'custom' && custom ? [[custom.A,'A'],[custom.B,'B'],[custom.C,'C'],[custom.D,'D']]
    : [[90,'A'],[80,'B'],[70,'C'],[60,'D']];
  for (var i = 0; i < rows.length; i++) if (isFinite(rows[i][0]) && pct >= rows[i][0]) return rows[i][1];
  return 'F';
}
function easyGraderCalc(total, count, mode, scale, custom, roundUp) {
  if (![total, count].every(isFinite) || total <= 0 || total > 1000 || count < 0 || count > total) return null;
  if (scale === 'custom' && (!custom || !inRange(custom.A, 0, 100) || !inRange(custom.B, 0, 100) ||
      !inRange(custom.C, 0, 100) || !inRange(custom.D, 0, 100) ||
      !(custom.A > custom.B && custom.B > custom.C && custom.C > custom.D))) return null;
  var wrong = mode === 'correct' ? total - count : count;
  var correct = total - wrong, pct = correct / total * 100;
  var letterPct = roundUp ? Math.round(pct) : pct;
  var cutoffs = scale === 'seven' ? {A:93,B:85,C:77,D:70}
    : scale === 'custom' && custom ? custom : {A:90,B:80,C:70,D:60};
  var missBudget = {};
  ['A','B','C','D'].forEach(function (L) {
    missBudget[L] = Math.floor(total * (1 - cutoffs[L] / 100) + 1e-9);
  });
  return { total: total, wrong: wrong, correct: correct, pct: pct,
    letter: letterForScale(letterPct, scale, custom),
    plainLetter: letterForScale(pct, 'plain'), plusMinusLetter: letterFor(pct),
    gpaPoints: pointsForPercent(pct), eachWorth: 100 / total, missBudget: missBudget };
}
function stackStats(percents) {
  var v = percents.filter(isFinite);
  if (!v.length) return null;
  var dist = {A:0,B:0,C:0,D:0,F:0};
  v.forEach(function (pct) { dist[letterForScale(pct, 'plain')]++; });
  return { count: v.length, average: v.reduce(function (a,b){return a+b;},0) / v.length,
    high: Math.max.apply(null, v), low: Math.min.apply(null, v), distribution: dist };
}

function percentOf(part, whole) {
  /* part may pass whole where bonus points are intended (42/40); never below 0. */
  if (!inRange(part, 0, null) || !isFinite(whole) || whole <= 0) return null;
  return part / whole * 100;
}
/* courses: {points, credits, bonus} -> {gpa, unweighted, credits, qualityPoints} */
function gpaCalc(courses) {
  var cr = 0, qp = 0, uqp = 0, invalid = false;
  courses.forEach(function (c) {
    if ((isFinite(c.points) && !inRange(c.points, 0, 4)) ||
        (isFinite(c.credits) && c.credits < 0) ||
        (isFinite(c.bonus) && !inRange(c.bonus, 0, 1))) invalid = true;
    else if (isFinite(c.points) && isFinite(c.credits) && c.credits > 0) {
      var bonus = isFinite(c.bonus) ? c.bonus : 0;
      cr += c.credits; qp += (c.points + (c.points > 0 ? bonus : 0)) * c.credits; uqp += c.points * c.credits;
    }
  });
  return !invalid && cr > 0 ? { gpa: qp / cr, unweighted: uqp / cr, credits: cr, qualityPoints: qp, unweightedQualityPoints: uqp } : null;
}
function gpaBand(gpa) {
  if (!isFinite(gpa)) return null;
  if (gpa >= 3.7) return '3.70-4.00 band (very strong)';
  if (gpa >= 3.5) return '3.50-3.69 band (strong)';
  if (gpa >= 3.0) return '3.00-3.49 band (solid B range)';
  if (gpa >= 2.5) return '2.50-2.99 band (fair range)';
  if (gpa >= 2.0) return '2.00-2.49 band (good-standing zone at many colleges)';
  return 'Below C (academic probation risk at many colleges)';
}
function neededGpa(prevGpa, prevCredits, targetGpa, nextCredits) {
  if (!inRange(prevGpa, 0, 5) || !inRange(targetGpa, 0, 5) || !inRange(prevCredits, 0, null) || !inRange(nextCredits, 0, null) || nextCredits <= 0) return null;
  return (targetGpa * (prevCredits + nextCredits) - prevGpa * prevCredits) / nextCredits;
}
function cumulativeGpa(prevGpa, prevCredits, courses) {
  var now = gpaCalc(courses);
  if (!inRange(prevGpa, 0, 5) || !inRange(prevCredits, 0, null)) return null;
  if (!now && courses.some(function (c) { return (isFinite(c.points) && !inRange(c.points, 0, 4)) || (isFinite(c.credits) && c.credits < 0); })) return null;
  var cr = prevCredits + (now ? now.credits : 0);
  if (cr <= 0) return null;
  var qp = prevGpa * prevCredits + (now ? now.qualityPoints : 0);
  return { gpa: qp / cr, credits: cr, termGpa: now ? now.gpa : null };
}
function curveScore(score, method, opts) {
  opts = opts || {};
  if (!inRange(score, 0, null)) return null;
  if (method === 'sqrt') return Math.min(100, 10 * Math.sqrt(Math.max(0, score)));
  if (method === 'linear') {
    if (!isFinite(opts.highest) || opts.highest <= 0) return null;
    return Math.min(100, score / opts.highest * 100);
  }
  if (method === 'shift') {
    if (!inRange(opts.classAverage, 0, null) || !inRange(opts.targetAverage, 0, 100)) return null;
    return Math.max(0, Math.min(100, score + (opts.targetAverage - opts.classAverage)));
  }
  return null;
}
/* Classes to attend in a row to reach target%, or classes that can be missed. */
function attendance(attended, total, target) {
  if (!inRange(attended, 0, null) || !inRange(total, 0, null) || total <= 0 || attended > total) return null;
  if (isFinite(target) && !inRange(target, 0, 100)) return null;
  var pct = attended / total * 100, need = null, canMiss = null;
  if (target > 0 && target < 100) {
    if (pct < target) need = Math.ceil((target * total - 100 * attended) / (100 - target));
    else canMiss = Math.floor((100 * attended - target * total) / target);
  }
  return { percent: pct, need: need, canMiss: canMiss };
}

/* subjects: {points, credits} on a 10-point scale -> credit-weighted SGPA */
function sgpaCalc(subjects) {
  var cr = 0, qp = 0, invalid = false;
  subjects.forEach(function (x) {
    if ((isFinite(x.points) && !inRange(x.points, 0, 10)) || (isFinite(x.credits) && x.credits < 0)) invalid = true;
    else if (isFinite(x.points) && isFinite(x.credits) && x.credits > 0) { cr += x.credits; qp += x.points * x.credits; }
  });
  return !invalid && cr > 0 ? { sgpa: qp / cr, credits: cr } : null;
}
/* IB Diploma total: six subject grades 1-7 plus 0-3 TOK/EE bonus points. */
function ibTotal(grades, bonus) {
  if (!Array.isArray(grades) || grades.length !== 6) return null;
  for (var i = 0; i < 6; i++) if (!isFinite(grades[i]) || grades[i] < 1 || grades[i] > 7 || grades[i] % 1 !== 0) return null;
  if (!isFinite(bonus) || bonus < 0 || bonus > 3 || bonus % 1 !== 0) return null;
  var subjects = grades.reduce(function (a, b) { return a + b; }, 0);
  return { subjects: subjects, bonus: bonus, total: subjects + bonus };
}
/* Full grading chart: every score from total down to 0 with % and letter. */
function gradingScaleRows(total) {
  if (!isFinite(total) || total <= 0) return null;
  var rows = [], step = total > 100 ? Math.ceil(total / 100) : 1;
  for (var score = total; score >= 0; score -= step) {
    var pct = score / total * 100;
    rows.push({ score: score, percent: pct, letter: letterFor(pct) });
  }
  if (rows[rows.length - 1].score !== 0) rows.push({ score: 0, percent: 0, letter: 'F' });
  return rows;
}

/* Grade scale chart rows: [min%, max%, letter, GPA points] by scale type. */
function gradeScaleRows(type) {
  if (type === 'ten') return [[90,100,'A',4.0],[80,89,'B',3.0],[70,79,'C',2.0],[60,69,'D',1.0],[0,59,'F',0.0]];
  if (type === 'seven') return [[93,100,'A',4.0],[85,92,'B',3.0],[77,84,'C',2.0],[70,76,'D',1.0],[0,69,'F',0.0]];
  return [[97,100,'A+',4.0],[93,96,'A',4.0],[90,92,'A-',3.7],[87,89,'B+',3.3],[83,86,'B',3.0],[80,82,'B-',2.7],
          [77,79,'C+',2.3],[73,76,'C',2.0],[70,72,'C-',1.7],[67,69,'D+',1.3],[63,66,'D',1.0],[60,62,'D-',0.7],[0,59,'F',0.0]];
}
function gradeScaleLookup(percent, type) {
  if (!inRange(percent, 0, null)) return null;
  var rows = gradeScaleRows(type);
  for (var i = 0; i < rows.length; i++) if (percent >= rows[i][0]) return { letter: rows[i][2], points: rows[i][3], range: rows[i] };
  return { letter: 'F', points: 0, range: rows[rows.length - 1] };
}
/* Rough AP 1-5 estimate from weighted composite %. Boundaries vary by subject/year. */
function apScoreEstimate(mcqCorrect, mcqTotal, frqPoints, frqTotal, mcqWeight) {
  if (![mcqCorrect, mcqTotal, frqPoints, frqTotal, mcqWeight].every(isFinite)) return null;
  if (mcqTotal <= 0 || frqTotal <= 0 || mcqWeight < 0 || mcqWeight > 100) return null;
  if (mcqCorrect < 0 || mcqCorrect > mcqTotal || frqPoints < 0 || frqPoints > frqTotal) return null;
  var mcqPct = mcqCorrect / mcqTotal * 100, frqPct = frqPoints / frqTotal * 100;
  var composite = mcqPct * mcqWeight / 100 + frqPct * (100 - mcqWeight) / 100;
  var score = composite >= 70 ? 5 : composite >= 55 ? 4 : composite >= 40 ? 3 : composite >= 25 ? 2 : 1;
  return { mcqPct: mcqPct, frqPct: frqPct, composite: composite, score: score };
}
function percentageDecrease(start, end) {
  if (!isFinite(start) || !isFinite(end) || start === 0) return null;
  return { decrease: (start - end) / Math.abs(start) * 100, difference: start - end };
}
function percentageOff(price, percent, taxPercent) {
  if (!inRange(price, 0, null) || !inRange(percent, 0, 100)) return null;
  if (isFinite(taxPercent) && !inRange(taxPercent, 0, 100)) return null;
  var savings = price * percent / 100, sale = price - savings;
  var tax = isFinite(taxPercent) && taxPercent > 0 ? sale * taxPercent / 100 : 0;
  return { savings: savings, salePrice: sale, tax: tax, total: sale + tax };
}
/* Standard normal CDF via Abramowitz-Stegun erf approximation. */
function normalCdf(z) {
  var t = 1 / (1 + 0.2316419 * Math.abs(z));
  var d = 0.3989422804014327 * Math.exp(-z * z / 2);
  var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
function zScoreCalc(x, mean, sd) {
  if (![x, mean, sd].every(isFinite) || sd <= 0) return null;
  var z = (x - mean) / sd, left = normalCdf(z);
  return { z: z, percentile: left * 100, areaLeft: left, areaRight: 1 - left };
}
/* Typical US grade for age on the school cutoff date (around Sept 1). */
function gradeForAge(age) {
  if (!inRange(age, 0, 120)) return null;
  var a = Math.floor(age);
  if (a < 5) return { grade: 'Preschool / pre-K', age: a };
  if (a === 5) return { grade: 'Kindergarten', age: a };
  if (a >= 18) return { grade: '12th grade or graduated', age: a };
  var g = a - 5, suffix = g === 1 ? 'st' : g === 2 ? 'nd' : g === 3 ? 'rd' : 'th';
  return { grade: g + suffix + ' grade', age: a };
}
function actComposite(english, math, reading, science) {
  if (![english, math, reading].every(isFinite)) return null;
  if ([english, math, reading].some(function (x) { return x < 1 || x > 36; })) return null;
  if (isFinite(science) && science !== 0 && (science < 1 || science > 36)) return null;
  var avg = (english + math + reading) / 3;
  var four = isFinite(science) && science > 0 ? (english + math + reading + science) / 4 : null;
  return { average: avg, composite: Math.round(avg), fourSectionAverage: four,
           fourSectionComposite: four == null ? null : Math.round(four) };
}
function winPercentage(wins, losses, ties, tiesHalf) {
  if (![wins, losses, ties].every(isFinite) || wins < 0 || losses < 0 || ties < 0) return null;
  var games = wins + losses + ties;
  if (games <= 0) return null;
  var effective = tiesHalf ? wins + ties / 2 : wins;
  return { percent: effective / games * 100, games: games };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { inRange: inRange, letterFor: letterFor, letterForFloors: letterForFloors, homeGradeCalc: homeGradeCalc, gradeValue: gradeValue, pointsForPercent: pointsForPercent, weightedAverage: weightedAverage,
    simpleAverage: simpleAverage, gradeNeeded: gradeNeeded, projectedGrade: projectedGrade,
    percentOf: percentOf, gpaCalc: gpaCalc, cumulativeGpa: cumulativeGpa, neededGpa: neededGpa, curveScore: curveScore, attendance: attendance,
    sgpaCalc: sgpaCalc, ibTotal: ibTotal, gradingScaleRows: gradingScaleRows,
    gradeScaleRows: gradeScaleRows, gradeScaleLookup: gradeScaleLookup, apScoreEstimate: apScoreEstimate,
    percentageDecrease: percentageDecrease, percentageOff: percentageOff, normalCdf: normalCdf,
    zScoreCalc: zScoreCalc, gradeForAge: gradeForAge, actComposite: actComposite, winPercentage: winPercentage, homeGradeCalc: homeGradeCalc, gradeValue: gradeValue, finalGradeCalc: finalGradeCalc,
    countsAsTestNeeded: countsAsTestNeeded, replaceLowestNeeded: replaceLowestNeeded, pointsFinalNeeded: pointsFinalNeeded, ceil1: ceil1, gpaBand: gpaBand, letterForScale: letterForScale, easyGraderCalc: easyGraderCalc, stackStats: stackStats };
}

/* ---------------- DOM wiring ---------------- */
if (typeof document !== 'undefined') {
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  function resultBox(el, big, lines) {
    var chip = '';
    var m = /\(([A-F][+-]?)\)/.exec(big) ? null : /Letter grade: <strong>([A-F][+-]?)<\/strong>/.exec((lines||[]).join(' '));
    if (m) chip = ' <span class="letter-chip band-' + m[1].charAt(0).toLowerCase() + '">' + m[1] + '</span>';
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="result-main">' + big + chip + '</div>' +
      (lines && lines.length ? '<div class="result-lines">' + lines.map(function (l) { return '<div>' + l + '</div>'; }).join('') + '</div>' : '');
    el.classList.add('show');
  }
  function field(label, id, value, attrs) {
    return '<label class="field"><span>' + label + '</span><input id="' + id + '" type="number" inputmode="decimal" step="any" aria-label="' +
      label.replace(/"/g, '&quot;') + '" value="' +
      (value == null ? '' : value) + '" ' + (attrs || '') + '></label>';
  }
  /* Central validation: checks are [element, value, label, min, max, minExclusive].
     Blank (NaN) values are left to each calculator's "enter ..." message; a
     filled value outside its range gets one clear message and aria-invalid. */
  function rangeMessage(value, label, min, max, minExclusive) {
    if (!isFinite(value)) return null;
    if (value < min || (minExclusive && value === min) || (max != null && value > max)) {
      var low = minExclusive ? 'above ' + min : min + ' or more';
      return label + ' must be ' + low + (max != null ? ' and at most ' + max : '') + '.';
    }
    return null;
  }
  function firstRangeError(checks) {
    var first = null;
    checks.forEach(function (c) {
      var msg = rangeMessage(c[1], c[2], c[3], c[4], c[5]);
      if (c[0]) { if (msg) c[0].setAttribute('aria-invalid', 'true'); else c[0].removeAttribute('aria-invalid'); }
      if (msg && !first) first = msg;
    });
    return first;
  }
  function showInvalid(out, msg, extra) {
    if (extra) extra.innerHTML = '';
    return resultBox(out, msg, ['Fix that value and the result will update.']);
  }

  var LETTERS = Object.keys(GRADE_POINTS);
  function letterOptions(sel) {
    return LETTERS.map(function (l) { return '<option' + (l === sel ? ' selected' : '') + '>' + l + '</option>'; }).join('');
  }

  /* Row-based calculators share a table builder. kind: weighted | average | points | gpa | gpaPercent */
  function rowCalc(root, cfg) {
    var kind = cfg.kind;
    var head = { weighted: ['Name', 'Grade (%)', 'Weight (%)'], average: ['Name', 'Grade (%)'],
      points: ['Name', 'Points earned', 'Points possible'],
      gpa: cfg.noCredits ? ['Class', 'Grade'] : (cfg.levels ? ['Course', 'Grade', 'Credits', 'Level'] : ['Course', 'Grade', 'Credits']),
      sgpa: ['Subject', 'Grade points (of 10)', 'Credits'],
      powerschool: ['Category', 'Grade (%) / points earned', 'Weight (%) / points possible'],
      homeGrade: ['Name', 'Grade (% or letter) / points earned', 'Weight (%) / points possible'],
      gpaPercent: ['Course', 'Grade (%)', 'Credits', 'Level'] }[kind];
    if (cfg.labels) head = cfg.labels;
    root.innerHTML =
      (kind === 'powerschool' ? '<div class="field-grid"><label class="field"><span>Grading mode</span><select id="ps-mode" aria-label="Grading mode">' +
        '<option value="weighted">Category weighting</option><option value="points">Total points</option></select></label></div>' : '') +
      (kind === 'homeGrade' ? '<div class="field-grid"><label class="field"><span>Grading mode</span><select id="home-mode" aria-label="Grading mode">' +
        '<option value="weighted">Weighted categories (%)</option><option value="points">Total points</option><option value="letter">Letter grades with weights</option></select></label></div>' +
        '<div class="field-grid">' + field('Target overall grade % (optional)','homeTarget',(cfg.homeDefaults||{}).target) + field('Remaining weight % (optional)','homeRemaining',(cfg.homeDefaults||{}).remaining) + field('What-if score on remaining work % (optional)','homeWhatIf',(cfg.homeDefaults||{}).whatIf) + '</div>' + '<details class="scale-edit"><summary>Your school grade scale (optional)</summary><div class="field-grid">' + field('A starts at %','scaleA',90) + field('B starts at %','scaleB',80) + field('C starts at %','scaleC',70) + field('D starts at %','scaleD',60) + '</div><p class="note">Leave as 90/80/70/60 for the common scale, or enter your syllabus cut-offs. Mixed rows work too: type 92 in one row and B+ in another.</p></details>' : '') +
      (cfg.prev ? '<div class="field-grid">' + field('Previous GPA', 'prevGpa', cfg.prev[0]) + field('Previous credits', 'prevCredits', cfg.prev[1]) + field('Target GPA (optional)', 'prevTarget', '') + field('Credits still to take', 'prevNextCredits', 15) + '</div>' : '') +
      (cfg.planner ? '<div class="field-grid">' + field('Previous GPA (optional)', 'planPrevGpa', '') + field('Previous credits (optional)', 'planPrevCredits', '') + field('Target GPA (optional)', 'planTarget', '') + field('Credits next term', 'planNextCredits', 15) + '</div>' : '') +
      '<div class="table-wrap"><table class="calc-table"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') +
      '<th><span class="sr-only">Remove</span></th></tr></thead><tbody></tbody></table></div>' +
      '<div class="tool-actions"><button type="button" class="btn btn-ghost add-row">' + (kind === 'gpa' || kind === 'gpaPercent' ? 'Add course' : kind === 'sgpa' || kind === 'points' ? 'Add subject' : kind === 'average' ? 'Add grade' : 'Add category') + '</button><button type="button" class="btn btn-ghost reset-rows">Reset</button></div>' +
      '<div class="result" aria-live="polite"></div>';
    var tbody = $('tbody', root), out = $('.result', root);

    function addRow(data) {
      data = data || {};
      var tr = document.createElement('tr');
      var nameLabel = (kind === 'gpa' || kind === 'gpaPercent') ? 'Course name'
        : kind === 'sgpa' ? 'Subject name'
        : kind === 'average' ? 'Assessment name' : 'Category name';
      var cells = '<td><input class="r-name" type="text" value="' + (data[0] || '') + '" aria-label="' + nameLabel + '"></td>';
      if (kind === 'gpa') {
        cells += '<td><select class="r-grade" aria-label="Course grade"><option value=""' + (!data[1] ? ' selected' : '') + '>Select grade</option>' + letterOptions(data[1] || '') + '<option value="P"' + (data[1] === 'P' ? ' selected' : '') + '>P (pass/fail, excluded)</option><option value="W"' + (data[1] === 'W' ? ' selected' : '') + '>W (withdrawn, excluded)</option></select></td>';
        if (!cfg.noCredits) cells += '<td><input class="r-credits" type="number" inputmode="decimal" step="any" min="0" value="' + (data[2] == null ? 3 : data[2]) + '" aria-label="Course credits"></td>';
        if (cfg.levels) cells += '<td><select class="r-level" aria-label="Course level">' +
          ['Regular', 'Honors', 'AP / IB'].map(function (l) { return '<option' + (l === data[3] ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></td>';
      } else if (kind === 'average') {
        cells += '<td><input class="r-grade" type="number" inputmode="decimal" step="any" min="0" value="' + (data[1] == null ? '' : data[1]) + '" aria-label="Grade percent"></td>';
      } else if (kind === 'gpaPercent') {
        cells += '<td><input class="r-grade" type="number" inputmode="decimal" step="any" min="0" value="' + (data[1] == null ? '' : data[1]) + '" aria-label="Course grade percent"></td>' +
                 '<td><input class="r-credits" type="number" inputmode="decimal" step="any" min="0" value="' + (data[2] == null ? 1 : data[2]) + '" aria-label="Course credits"></td>' +
                 '<td><select class="r-level" aria-label="Course level">' +
          ['Regular', 'Honors', 'AP / IB'].map(function (l) { return '<option' + (l === data[3] ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></td>';
      } else if (kind === 'homeGrade') {
        cells += '<td><input class="r-a" type="text" inputmode="decimal" value="' + (data[1] == null ? '' : data[1]) + '" aria-label="Category score percent or letter grade"></td>' +
                 '<td><input class="r-b" type="number" inputmode="decimal" step="any" min="0" value="' + (data[2] == null ? '' : data[2]) + '" aria-label="Category weight percent or points possible"></td>';
      } else {
        var aLabel = cfg.labels ? cfg.labels[1] : kind === 'points' ? 'Points earned' : kind === 'sgpa' ? 'Grade points out of 10'
          : kind === 'powerschool' ? 'Category score percent or points earned' : 'Category score percent';
        var bLabel = cfg.labels ? cfg.labels[2] : kind === 'points' ? 'Points possible' : kind === 'sgpa' ? 'Subject credits'
          : kind === 'powerschool' ? 'Category weight percent or points possible' : 'Category weight percent';
        var aMax = kind === 'sgpa' ? ' max="10"' : '';
        var bMax = kind === 'weighted' ? ' max="100"' : '';
        cells += '<td><input class="r-a" type="number" inputmode="decimal" step="any" min="0"' + aMax + ' value="' + (data[1] == null ? '' : data[1]) + '" aria-label="' + aLabel + '"></td>' +
                 '<td><input class="r-b" type="number" inputmode="decimal" step="any" min="0"' + bMax + ' value="' + (data[2] == null ? '' : data[2]) + '" aria-label="' + bLabel + '"></td>';
      }
      cells += '<td><button type="button" class="row-remove" aria-label="Remove ' +
        ((kind === 'gpa' || kind === 'gpaPercent') ? 'course' : kind === 'sgpa' ? 'subject' : 'category') + ' row">&times;</button></td>';
      tr.innerHTML = cells;
      tbody.appendChild(tr);
      $('.row-remove', tr).addEventListener('click', function () { tr.remove(); calc(); });
      $$('input,select', tr).forEach(function (i) { i.addEventListener('input', calc); });
    }

    function bonusFor(level) {
      if (level === 'Honors') return cfg.honorsBonus == null ? 0.5 : cfg.honorsBonus;
      if (level === 'AP / IB') return cfg.apBonus == null ? 1.0 : cfg.apBonus;
      return 0;
    }
    function courses() {
      return $$('tr', tbody).map(function (tr) {
        var lvl = $('.r-level', tr);
        var points = kind === 'gpaPercent' ? pointsForPercent(num($('.r-grade', tr).value))
                                           : GRADE_POINTS[$('.r-grade', tr).value];
        var crEl = $('.r-credits', tr);
        return { points: points, credits: crEl ? num(crEl.value) : 1, bonus: lvl ? bonusFor(lvl.value) : 0,
          name: $('.r-name', tr).value, grade: $('.r-grade', tr).value, level: lvl ? lvl.value : 'Regular' };
      });
    }
    function validateRows() {
      var checks = [], textError = null, textErrorEl = null;
      function add(el, label, min, max, excl) { if (el) checks.push([el, num(el.value), label, min, max, excl]); }
      $$('tr', tbody).forEach(function (tr) {
        var a = $('.r-a', tr), b = $('.r-b', tr), grade = $('.r-grade', tr), credits = $('.r-credits', tr);
        if (kind === 'homeGrade') {
          var mode = $('#home-mode', root).value;
          if (a && a.value.trim() !== '' && !isFinite(gradeValue(a.value)))
            textErrorEl = a, textError = 'Each grade must be a percentage or a letter grade (A+ to F).';
          else if (a) checks.push([a, gradeValue(a.value), 'Category score', 0, null]);
          add(b, mode === 'points' ? 'Points possible' : 'Category weight', 0, mode === 'points' ? null : 100,
              mode === 'points' && isFinite(gradeValue(a && a.value)));
        } else if (kind === 'weighted') {
          add(a, 'Category score', 0, null); add(b, 'Category weight', 0, 100);
        } else if (kind === 'powerschool') {
          var psMode = $('#ps-mode', root).value;
          add(a, psMode === 'points' ? 'Points earned' : 'Category score', 0, null);
          add(b, psMode === 'points' ? 'Points possible' : 'Category weight', 0, psMode === 'points' ? null : 100,
              psMode === 'points' && isFinite(num(a && a.value)));
        } else if (kind === 'points') {
          add(a, cfg.labels ? cfg.labels[1] : 'Points earned', 0, null); add(b, cfg.labels ? cfg.labels[2] : 'Points possible', 0, null, isFinite(num(a && a.value)));
        } else if (kind === 'sgpa') {
          add(a, 'Grade points', 0, 10); add(b, 'Subject credits', 0, null, true);
        } else if (kind === 'average') {
          add(grade, 'Grade', 0, null);
        } else if (kind === 'gpaPercent') {
          add(grade, 'Course grade', 0, null); add(credits, 'Course credits', 0, null, true);
        } else if (kind === 'gpa') {
          add(credits, 'Course credits', 0, null, true);
        }
      });
      if (kind === 'homeGrade') {
        add($('#homeTarget', root), 'Target overall grade', 0, 100);
        add($('#homeRemaining', root), 'Remaining weight', 0, 100);
        add($('#homeWhatIf', root), 'What-if score', 0, null);
        ['scaleA', 'scaleB', 'scaleC', 'scaleD'].forEach(function (id) {
          add($('#' + id, root), 'Grade scale cut-off', 0, 100);
        });
      }
      if (cfg.prev) {
        add($('#prevGpa', root), 'Previous GPA', 0, 5);
        add($('#prevCredits', root), 'Previous credits', 0, null);
        add($('#prevTarget', root), 'Target GPA', 0, 5);
        add($('#prevNextCredits', root), 'Credits still to take', 0, null, true);
      }
      if (cfg.planner) {
        add($('#planPrevGpa', root), 'Previous GPA', 0, 5);
        add($('#planPrevCredits', root), 'Previous credits', 0, null);
        add($('#planTarget', root), 'Target GPA', 0, 5);
        add($('#planNextCredits', root), 'Credits next term', 0, null, true);
      }
      var msg = firstRangeError(checks);
      if (textError) { if (textErrorEl) textErrorEl.setAttribute('aria-invalid', 'true'); return textError; }
      if (msg) return msg;
      if (kind === 'homeGrade') {
        var floors = ['scaleA', 'scaleB', 'scaleC', 'scaleD'].map(function (id) { return num($('#' + id, root).value); });
        if (floors.every(isFinite) && !(floors[0] > floors[1] && floors[1] > floors[2] && floors[2] > floors[3]))
          return 'Grade scale cut-offs must go down from A to D (for example 90, 80, 70, 60).';
      }
      return null;
    }
    function calc() {
      var invalidMsg = validateRows();
      if (invalidMsg) return showInvalid(out, invalidMsg);
      if (kind === 'homeGrade') {
        var mode = $('#home-mode', root).value;
        var hrows = $$('tr', tbody).map(function (tr) { return { name: $('.r-name', tr).value, grade: $('.r-a', tr).value, weight: num($('.r-b', tr).value) }; });
        var hr = homeGradeCalc(hrows, mode, num($('#homeTarget', root).value), num($('#homeRemaining', root).value), num($('#homeWhatIf', root).value));
        if (!hr) return resultBox(out, 'Enter grades and weights', []);
        var floors=[$('#scaleA',root),$('#scaleB',root),$('#scaleC',root),$('#scaleD',root)].map(function(e){return e?num(e.value):NaN;}); var customScale=floors.every(isFinite)&&floors[0]>floors[1]&&floors[1]>floors[2]&&floors[2]>floors[3]; var shownLetter=customScale?letterForFloors(hr.average,floors):hr.letter; var hl = ['Letter grade: <strong>' + shownLetter + '</strong>' + (customScale?' on your scale ('+floors.join('/')+')':'')];
        if (mode === 'points') hl.push(fmt(hr.earned,1) + ' of ' + fmt(hr.possible,1) + ' points');
        else {
          hl.push('Total weight entered: ' + fmt(hr.totalWeight,1) + '%');
          hr.contributions.forEach(function(c){ if(c.name) hl.push(c.name + ' adds ' + fmt(c.points,2) + ' points to your grade'); });
          if (hr.totalWeight>100.01) hl.push('Weights add up to more than 100%; check for a typo.'); else if (hr.totalWeight<99.99) hl.push('Weights do not add to 100% yet, so this is your grade on entered work; remaining weight: ' + fmt(hr.remainingWeight,1) + '%');
          if (hr.needed != null) hl.push(hr.needed>100 ? 'Target needs ' + fmt(hr.needed,1) + '% on remaining work, above 100%, not reachable without extra credit.' : hr.needed<=0 ? 'Target already secured even with 0% on remaining work.' : 'Average needed on remaining work for your target: <strong>' + fmt(hr.needed,1) + '%</strong>');
          if (hr.projected != null) hl.push('What-if projected final grade: <strong>' + fmt(hr.projected,1) + '% (' + letterFor(hr.projected) + ')</strong>');
          if (mode!=='points') hl.push('Letter entries use the midpoint of each band as an estimate; percents stay exact.');
        }
        return resultBox(out, fmt(hr.average,1) + '%', hl);
      }
      if (kind === 'weighted') {
        var rows = $$('tr', tbody).map(function (tr) { return { grade: num($('.r-a', tr).value), weight: num($('.r-b', tr).value) }; });
        var r = weightedAverage(rows);
        if (!r) return resultBox(out, 'Enter grades and weights', []);
        var lines = ['Letter grade: <strong>' + letterFor(r.average) + '</strong>', 'Total weight entered: ' + fmt(r.totalWeight, 1) + '%'];
        if (r.totalWeight > 100.01) lines.push('Weights add up to more than 100%; check for a typo.'); else if (r.totalWeight < 99.99) lines.push('Weights do not add up to 100% yet, so this is the average of what you entered so far.');
        if (rows.some(function (x) { return isFinite(x.grade) && x.grade > 100; })) lines.push('A category grade above 100% was entered. That is right only for extra credit; if you typed points earned, enter the category percentage instead.');
        return resultBox(out, fmt(r.average) + '%', lines);
      }
      if (kind === 'average') {
        var vals = $$('tr', tbody).map(function (tr) { return num($('.r-grade', tr).value); });
        var a = simpleAverage(vals);
        if (a == null) return resultBox(out, 'Enter your grades', []);
        var alines = ['Letter grade: <strong>' + letterFor(a) + '</strong>',
          'Based on ' + vals.filter(isFinite).length + ' grades'];
        if (vals.some(function (x) { return isFinite(x) && x > 100; })) alines.push('A grade above 100% was entered. That is right only for extra credit; check for a typo.');
        return resultBox(out, fmt(a) + '%', alines);
      }
      if (kind === 'points') {
        var earned = 0, possible = 0, subjLines = [], lostGross = 0, aboveGross = 0;
        $$('tr', tbody).forEach(function (tr) {
          var e = num($('.r-a', tr).value), p = num($('.r-b', tr).value);
          if (isFinite(e) && isFinite(p) && p > 0) { earned += e; possible += p;
            if (cfg.unit === 'marks') {
              var nm = (($('.r-name', tr) && $('.r-name', tr).value) || 'Subject').replace(/[<>&]/g, '');
              lostGross += Math.max(p - e, 0); aboveGross += Math.max(e - p, 0);
              subjLines.push(nm + ': ' + fmt(e, 1) + ' of ' + fmt(p, 1) + ' = ' + fixedHalfUp(e / p * 100, 2) + '%'
                + (e > p ? ' (' + fmt(e - p, 1) + ' marks above total: extra credit or a typo; 0 marks lost in this subject)'
                         : ' (' + fmt(p - e, 1) + ' marks lost)'));
            } }
        });
        var pct = percentOf(earned, possible);
        var unit = cfg.unit || 'points';
        if (pct == null) return resultBox(out, 'Enter ' + (cfg.labels ? cfg.labels[1].toLowerCase() + ' and ' + cfg.labels[2].toLowerCase() : 'points earned and possible'), []);
        var plines2 = ['Letter grade: <strong>' + letterFor(pct) + '</strong>',
          fmt(earned, 1) + ' of ' + fmt(possible, 1) + ' ' + unit].concat(subjLines);
        if (cfg.unit === 'marks') plines2.push('Marks lost: ' + fmt(lostGross, 1)
          + (aboveGross > 0 ? ' · Marks above subject totals (extra credit, not netted against marks lost): ' + fmt(aboveGross, 1) : ''));
        var overRow = $$('tr', tbody).some(function (tr) { var e = num($('.r-a', tr).value), q = num($('.r-b', tr).value); return isFinite(e) && isFinite(q) && q > 0 && e > q; });
        if (overRow && cfg.unit !== 'marks') plines2.push('A row has more ' + unit + ' than its total. That is right only for extra credit; check for a typo.');
        if (pct > 100) plines2.push('Above 100% is extra credit; check for a typo.');
        return resultBox(out, (cfg.unit === 'marks' ? fixedHalfUp(pct, 2) : fmt(pct)) + '%', plines2);
      }
      if (kind === 'sgpa') {
        var subjects = $$('tr', tbody).map(function (tr) { return { points: num($('.r-a', tr).value), credits: num($('.r-b', tr).value) }; });
        var sg = sgpaCalc(subjects);
        if (!sg) return resultBox(out, 'Enter grade points and credits', []);
        return resultBox(out, fixedHalfUp(sg.sgpa, 2) + ' SGPA', ['Total credits: ' + fmt(sg.credits, 1),
          'On a 10-point scale. Percentage conversion varies by university (use your university published formula; x9.5 is a CBSE school CGPA rule, not a university SGPA rule).']);
      }
      if (kind === 'powerschool') {
        var mode = $('#ps-mode', root).value;
        if (mode === 'weighted') {
          var prows = $$('tr', tbody).map(function (tr) { var g0 = num($('.r-a', tr).value); return { grade: isFinite(g0) ? Math.round(g0) : g0, weight: num($('.r-b', tr).value) }; });
          var pr = weightedAverage(prows);
          if (!pr) return resultBox(out, 'Enter category grades and weights', []);
          var pl = ['Letter grade: <strong>' + letterFor(pr.average) + '</strong>', 'Mode: category weighting (each category percentage rounded to a whole number first, as PowerSchool does), total weight entered ' + fmt(pr.totalWeight, 1) + '%'];
          if (pr.totalWeight > 100.01) pl.push('Weights add up to more than 100%; check for a typo.'); else if (pr.totalWeight < 99.99) pl.push('Weights do not add up to 100% yet, so this is the average of what you entered so far.');
          if ($$('tr', tbody).some(function (tr) { var g1 = num($('.r-a', tr).value); return isFinite(g1) && g1 > 100; }))
            pl.push('A category grade above 100% was entered. That is right only for extra credit; if you typed points earned, switch to total points mode or enter the category percentage instead.');
          return resultBox(out, fmt(pr.average) + '%', pl);
        }
        var pe = 0, pp = 0;
        $$('tr', tbody).forEach(function (tr) {
          var e2 = num($('.r-a', tr).value), p2 = num($('.r-b', tr).value);
          if (isFinite(e2) && isFinite(p2) && p2 > 0) { pe += e2; pp += p2; }
        });
        var ppct = percentOf(pe, pp);
        if (ppct == null) return resultBox(out, 'Enter points earned and points possible', []);
        var ppl = ['Letter grade: <strong>' + letterFor(ppct) + '</strong>',
          'Mode: total points, ' + fmt(pe, 1) + ' of ' + fmt(pp, 1) + ' points'];
        var overPsRow = $$('tr', tbody).some(function (tr) { var e3 = num($('.r-a', tr).value), p3 = num($('.r-b', tr).value); return isFinite(e3) && isFinite(p3) && p3 > 0 && e3 > p3; });
        if (overPsRow) ppl.push('A row has more points earned than points possible, so it is above 100%. That is right only for extra credit; check for a typo, or that category percentages were not typed into points mode.');
        if (ppct > 100) ppl.push('Above 100% overall is extra credit; check for a typo.');
        return resultBox(out, fmt(ppct) + '%', ppl);
      }
      if (cfg.prev) {
        var c = cumulativeGpa(num($('#prevGpa', root).value), num($('#prevCredits', root).value), courses());
        if (!c) return resultBox(out, 'Enter your previous GPA and credits', []);
        var cl = ['Total credits: ' + fmt(c.credits, 1)];
        if (c.termGpa != null) cl.push('GPA for the new courses: ' + fixedHalfUp(c.termGpa, 2));
        var pNeed = neededGpa(c.gpa, c.credits, num($('#prevTarget', root).value), num($('#prevNextCredits', root).value));
        if (pNeed != null) {
          if (pNeed > 4) cl.push('Target needs a ' + fixedHalfUp(pNeed, 2) + ' average over the next ' + fmt(num($('#prevNextCredits', root).value), 0) + ' credits, above 4.0, so the target is out of reach in those credits.');
          else cl.push('Average needed over the next ' + fmt(num($('#prevNextCredits', root).value), 0) + ' credits for your target: <strong>' + fixedHalfUp(Math.max(pNeed, 0), 2) + '</strong>');
        }
        return resultBox(out, fixedHalfUp(c.gpa, 2) + ' GPA', cl);
      }
      var courseList = courses();
      var g = gpaCalc(courseList);
      if (!g) return resultBox(out, 'Add at least one graded course', ['Pass/fail (P) and withdrawn (W) courses are excluded from GPA.']);
      var excludedCount = courseList.filter(function (c) { return c.grade === 'P' || c.grade === 'W'; }).length;
      var gl = cfg.noCredits ? ['Every class counts equally (' + fmt(g.credits, 0) + ' graded ' + (g.credits === 1 ? 'class' : 'classes') + (excludedCount ? ', ' + excludedCount + ' P/W excluded' : '') + ')'] : ['Total credits: ' + fmt(g.credits, 1)];
      if (cfg.noCredits && cfg.honorRoll) {
        gl.push(g.gpa >= 3.75 ? 'Honor roll check: at or above the common 3.75 high-honors line (your school line may differ).'
          : g.gpa >= 3.5 ? 'Honor roll check: at or above the common 3.5 honor roll line, ' + fmt(3.75 - g.gpa, 2) + ' below the common 3.75 high-honors line.'
          : 'Honor roll check: ' + fmt(3.5 - g.gpa, 2) + ' below the common 3.5 honor roll line (your school line may differ).');
      }
      if (cfg.planner) {
        gl = [Math.abs(g.gpa-g.unweighted)<0.001 ? 'Semester GPA: <strong>' + fixedHalfUp(g.gpa, 2) + '</strong>' : 'Weighted GPA: <strong>' + fixedHalfUp(g.gpa, 2) + '</strong> · Unweighted GPA: <strong>' + fixedHalfUp(g.unweighted, 2) + '</strong>',
              'Total credits: ' + fmt(g.credits, 1) + ' · Quality points: ' + fmt(g.qualityPoints, 1) + ' weighted, ' + fmt(g.unweightedQualityPoints, 1) + ' unweighted',
              'Standing: ' + gpaBand(g.unweighted) + ' (unweighted)'];
        courseList.forEach(function (c) {
          if (isFinite(c.points) && isFinite(c.credits) && c.credits > 0) {
            var eff = c.points + (c.points > 0 ? c.bonus : 0);
            gl.push((c.name || 'Course').replace(/</g, '&lt;') + ' ' + c.grade + (c.level && c.level !== 'Regular' ? ' (' + c.level + ')' : '') +
              ': ' + fmt(eff, 1) + ' × ' + fmt(c.credits, 1) + ' credits = ' + fmt(eff * c.credits, 1) + ' quality points');
          } else if (c.grade === 'P' || c.grade === 'W') {
            gl.push((c.name || 'Course').replace(/</g, '&lt;') + ' ' + c.grade + ': excluded from GPA');
          }
        });
        var pg = num($('#planPrevGpa', root).value), pc = num($('#planPrevCredits', root).value);
        var baseGpa = g.gpa, baseCredits = g.credits;
        if (isFinite(pg) && isFinite(pc) && pc > 0) {
          var cum = cumulativeGpa(pg, pc, courseList);
          if (cum) { gl.push('Cumulative GPA with previous record: <strong>' + fmt(cum.gpa) + '</strong> over ' + fmt(cum.credits, 1) + ' credits');
                     baseGpa = cum.gpa; baseCredits = cum.credits; }
        }
        var tg = num($('#planTarget', root).value), nc = num($('#planNextCredits', root).value);
        var need = neededGpa(baseGpa, baseCredits, tg, nc);
        if (need != null) {
          if (need > 4) {
            var needDouble = neededGpa(baseGpa, baseCredits, tg, nc * 2);
            gl.push('Target needs a ' + fmt(need) + ' average over the next ' + fmt(nc, 0) + ' credits, above 4.0, so not possible on a plain 4.0 scale in that time' +
              (needDouble != null ? '; over ' + fmt(nc * 2, 0) + ' credits it needs ' + fmt(needDouble) + '.' : '.'));
          } else gl.push('Average needed over the next ' + fmt(nc, 0) + ' credits for your target: <strong>' + fmt(Math.max(need, 0)) + '</strong>');
        }
      } else if (Math.abs(g.gpa - g.unweighted) > 0.001) gl.push('Unweighted GPA: ' + fixedHalfUp(g.unweighted, 2));
      return resultBox(out, fixedHalfUp(g.gpa, 2) + ' GPA', gl);
    }
    $('.add-row', root).addEventListener('click', function () { addRow(); calc(); });
    $('.reset-rows', root).addEventListener('click', function () { tbody.innerHTML = ''; addRow(); calc(); var ex = document.querySelector('.example-pill'); if (ex) ex.remove(); });
    if (kind === 'powerschool') $('#ps-mode', root).addEventListener('change', function () {
      /* Clear rows on mode switch: category %/weight values are not points
         earned/possible (the preset would read as 359 of 100 = 359%). */
      tbody.innerHTML = ''; addRow();
      var ths = $$('thead th', root), pts = this.value === 'points';
      if (ths[1]) ths[1].textContent = pts ? 'Points earned' : 'Grade (%)';
      if (ths[2]) ths[2].textContent = pts ? 'Points possible' : 'Weight (%)';
      var ex2 = document.querySelector('.example-pill'); if (ex2) ex2.remove();
      calc();
    });
    if (kind === 'homeGrade') ['home-mode','homeTarget','homeRemaining','homeWhatIf','scaleA','scaleB','scaleC','scaleD'].forEach(function(id){ $('#'+id, root).addEventListener('input', calc); });
    if (cfg.prev) ['prevGpa', 'prevCredits', 'prevTarget', 'prevNextCredits'].forEach(function (id) { $('#' + id, root).addEventListener('input', calc); });
    if (cfg.planner) ['planPrevGpa', 'planPrevCredits', 'planTarget', 'planNextCredits'].forEach(function (id) { $('#' + id, root).addEventListener('input', calc); });
    (cfg.rows || []).forEach(addRow);
    calc();
  }

  /* Simple field calculators, configured per page. */
  function fieldCalc(root, cfg) {
    var html = '<div class="field-grid">';
    cfg.fields.forEach(function (f) {
      if (f.type === 'select') {
        html += '<label class="field"><span>' + f.label + '</span><select id="f-' + f.id + '" aria-label="' + f.label.replace(/"/g, '&quot;') + '">' +
          f.options.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f.value ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
      } else if (f.type === 'text') {
        html += '<label class="field"><span>' + f.label + '</span><input id="f-' + f.id + '" type="text" aria-label="' + f.label.replace(/"/g, '&quot;') + '" value="' + (f.value == null ? '' : f.value) + '"></label>';
      } else {
        html += field(f.label, 'f-' + f.id, f.value);
      }
    });
    var isFinalPack = cfg.engine === 'needed' && cfg.finalPack;
    html += '</div>' + (isFinalPack ? '' :
      '<div class="tool-actions"><button type="button" class="btn btn-ghost reset-fields">Reset</button></div>');
    if (isFinalPack) {
      html += '<div class="tool-actions final-actions" aria-label="Goal shortcuts">' +
        '<span class="final-actions-label">Goal</span>' +
        [['A 90', 90], ['B 80', 80], ['C 70', 70], ['Pass 60', 60]].map(function (c) {
          return '<button type="button" class="btn btn-ghost goal-chip" data-target="' + c[1] + '">' + c[0] + '</button>';
        }).join('') + '<span class="final-actions-spacer"></span>' +
        '<button type="button" class="btn btn-ghost" id="copyResult">Copy result</button>' +
        '<button type="button" class="btn btn-ghost reset-fields">Reset</button></div>' +
        '<div class="result" aria-live="polite"></div>' +
        '<details><summary>Advanced: counts as a test, replaces lowest test, points class</summary>' +
        '<div class="field-grid">' +
        field('Tests category weight % (counts-as-test)', 'adv-testsWeight', '') +
        field('Tests taken so far', 'adv-testsTaken', '') +
        field('Final counts as this many tests', 'adv-countsAs', '') +
        field('Tests average %', 'adv-testsAverage', '') +
        field('Lowest test % (replace-lowest)', 'adv-lowest', '') +
        field('Number of tests (replace-lowest)', 'adv-testCount', '') +
        field('Points earned so far (points class)', 'adv-pointsEarned', '') +
        field('Final points', 'adv-finalPoints', '') +
        field('Total course points', 'adv-totalPoints', '') +
        '</div><p class="note">Fill only the group that matches your syllabus. Counts-as-test and replace-lowest use the tests weight as a share of the pre-final grade; see the worked examples below.</p></details>' +
        '<div class="planner"><h3>Multi-class planner: hardest final first</h3><div id="plannerRows"></div>' +
        '<button type="button" class="btn btn-ghost" id="plannerAdd">+ Add class</button>' +
        '<div id="plannerOut" aria-live="polite"></div></div>';
    }
    if (cfg.engine === 'easyGrader') {
      html += '<div class="tool-actions" aria-label="Test length presets">' +
        [10,15,20,25,30,40,50,100].map(function (n) {
          return '<button type="button" class="btn btn-ghost preset-total" data-total="' + n + '">' + n + 'Q</button>';
        }).join('') + '</div>' +
        '<div class="stack"><h3>Stack session: grade a whole class</h3>' +
        '<p class="note">Save each paper, then enter the next number wrong. Keys (when not typing in a field): W = one more wrong, E = half a point more wrong, R = save paper and reset count. No names needed; the list stays on this page.</p>' +
        '<div class="tool-actions"><button type="button" class="btn" id="stackSave">Save paper</button>' +
        '<button type="button" class="btn btn-ghost" id="stackCopy">Copy CSV</button>' +
        '<button type="button" class="btn btn-ghost" id="stackClear">Clear stack</button></div>' +
        '<div id="stackOut" aria-live="polite"></div></div>';
    }
    html += (isFinalPack ? '' : '<div class="result" aria-live="polite"></div>') + '<div class="calc-extra"></div>';
    root.innerHTML = html;
    var out = $('.result', root), extra = $('.calc-extra', root);
    function elFor(id) { return $('#f-' + id, root) || $('#' + id, root); }
    function v(id) { var el = elFor(id); return el ? num(el.value) : NaN; }
    function s(id) { var el = elFor(id); return el ? el.value : ''; }
    /* Error messages name the field exactly as labelled on this page
       (engines are shared across pages with different labels, e.g.
       testScore: "Your score"/"Maximum score" vs "Points earned"/
       "Points possible"). Unit/optional suffixes are dropped. */
    function fieldLabel(id, fallback) {
      var f = (cfg.fields || []).filter(function (x) { return x.id === id; })[0];
      if (!f || !f.label) return fallback;
      return f.label.replace(/\s*[—-]\s*optional.*$/i, '').replace(/\s*\([^)]*\)\s*$/, '');
    }
    function lowerFirst(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
    /* Singular/plural by the displayed (rounded) value: 1 point, 2 points. */
    function pointWord(n, d) { return fmt(Math.abs(n), d == null ? 1 : d) === '1' ? 'point' : 'points'; }

    var engines = {
      needed: function () {
        var cur = v('current'), des = v('desired'), wt = v('weight');
        if (!cfg.finalPack) {
          var need0 = gradeNeeded(cur, des, wt);
          if (need0 == null) return resultBox(out, 'Enter your grades and the exam weight', []);
          var lines0 = [];
          if (need0 > 100) lines0.push('That is above 100%, so the target is not reachable on this assessment alone. The highest grade you can still reach is ' +
            fmt(projectedGrade(cur, wt, 100)) + '%.');
          else if (need0 <= 0) lines0.push('You have already secured your target grade, even with a score of 0.');
          if (cur > 100) lines0.push('A current grade above 100% was entered. That is right only for extra credit; check for a typo.');
          else lines0.push('Letter grade needed: <strong>' + letterFor(need0) + '</strong>');
          return resultBox(out, fmt(Math.max(0, need0)) + '% Needed', lines0);
        }
        if (!isFinite(wt) || wt <= 0 || wt > 100)
          return resultBox(out, 'Enter your current grade, target and final weight', ['Check the syllabus grading breakdown, never guess the weight.']);
        var r = finalGradeCalc(cur, des, wt, { expected: v('expected'), passGrade: v('passGrade'), mustPass: v('mustPass') });
        if (!r) return resultBox(out, 'Enter your current grade, target and final weight', []);
        var lines = ['<strong>' + r.verdict + '</strong>, banked so far: ' + fmt(r.banked, 1) + ' points (' +
          fmt(cur, 1) + ' × ' + fmt(1 - wt / 100, 2) + '). Formula: (' + fmt(des, 1) + ' − ' + fmt(r.banked, 1) + ') ÷ ' + fmt(wt / 100, 2) + ' = ' + fmt(r.neededRaw, 1) + '%, shown rounded up.'];
        lines.push('Floor with 0 on the final: ' + fmt(r.floor, 1) + '% (' + letterFor(r.floor) + ') · Ceiling with 100: ' + fmt(r.ceiling, 1) + '% (' + letterFor(r.ceiling) + ')');
        lines.push(r.passNeeded <= 0 ? 'Pass line (' + fmt(r.passGrade, 0) + '%): already secured.' :
          'Pass line: score ' + fmt(ceil1(r.passNeeded), 1) + '% to finish at ' + fmt(r.passGrade, 0) + '%.');
        lines.push('To keep your current ' + fmt(cur, 1) + '% grade, score ' + fmt(r.keepGrade, 1) + '% on the final.');
        if (r.expectedCourse != null) lines.push('If you score ' + fmt(v('expected'), 1) + '% on the final, your course grade will be <strong>' + fmt(r.expectedCourse, 1) + '% (' + letterFor(r.expectedCourse) + ')</strong>.');
        if (r.mustPass != null) lines.push('Must-pass minimum ' + fmt(r.mustPass, 1) + '% applies: you need at least <strong>' + fmt(ceil1(Math.max(0, r.effectiveNeeded)), 1) + '%</strong> (the higher of the two thresholds).');
        if (r.verdict === 'Out of reach' && r.nextDown)
          lines.push('Best grade still possible: ' + fmt(r.ceiling, 1) + '%. Protect ' + r.nextDown.letter + ' (' + r.nextDown.floor + '%) with ' + fmt(ceil1(Math.max(0, r.nextDown.needed)), 1) + '% on the final.');
        if (r.verdict === 'Already secured') lines.push('Even a 0 keeps your target, still check must-sit and must-pass rules before skipping revision.');
        var adv = [];
        var cat = countsAsTestNeeded(cur, des, v('adv-testsAverage'), v('adv-testsWeight'), v('adv-testsTaken'), v('adv-countsAs'));
        if (cat != null) adv.push('Counts-as-test rule: you need <strong>' + fmt(ceil1(Math.max(0, cat)), 1) + '%</strong> on the final.');
        var rep = replaceLowestNeeded(cur, des, wt, v('adv-testsWeight'), v('adv-testCount'), v('adv-lowest'));
        if (rep != null && isFinite(v('adv-lowest'))) adv.push('Replace-lowest-test rule: you need <strong>' + fmt(ceil1(Math.max(0, rep)), 1) + '%</strong> on the final.');
        var pts = pointsFinalNeeded(v('adv-pointsEarned'), v('adv-finalPoints'), v('adv-totalPoints'), des);
        if (pts) adv.push('Points class: you need <strong>' + fmt(Math.max(0, pts.points), 1) + ' of ' + fmt(v('adv-finalPoints'), 0) + ' points (' + fmt(ceil1(Math.max(0, pts.percent)), 1) + '%)</strong>; the final is worth ' + fmt(pts.weight, 1) + '% of the course.');
        lines = lines.concat(adv);
        resultBox(out, fmt(r.needed, 1) + '% Needed', lines);
        var barW = Math.max(0, Math.min(100, r.neededRaw / 120 * 100));
        var letterRows = r.letters.map(function (l) {
          return '<tr><td>' + l.letter + ' (' + l.floor + '%+)</td><td>' +
            (l.secured ? 'Already secured' : l.out ? 'Out of reach (' + fmt(l.needed, 0) + '%)' : fmt(ceil1(l.needed), 1) + '%') + '</td></tr>';
        }).join('');
        var scenRows = r.scenarios.map(function (sc) {
          return '<tr><td>' + sc.score + '%</td><td>' + fmt(sc.course, 1) + '%</td><td>' + letterFor(sc.course) + '</td></tr>';
        }).join('');
        extra.innerHTML =
          '<div aria-hidden="true" style="background:#E8F2EE;border:1px solid #D9DED6;border-radius:8px;height:18px;margin:14px 0 4px">' +
          '<div style="background:#0E6655;height:100%;border-radius:8px;width:' + barW + '%"></div></div>' +
          '<p class="note">Needed score on a 0–120% bar. Past 100% means extra credit or a lower target.</p>' +
          '<h3>What every letter grade takes (plus/minus scale: A− from 90%, A from 93%)</h3><div class="table-wrap"><table class="calc-table chart"><thead><tr><th>Letter</th><th>Score needed on final</th></tr></thead><tbody>' + letterRows + '</tbody></table></div>' +
          '<p class="note"><strong>Out of reach</strong> means even 100% on the final cannot reach that letter. Aim for the next letter down instead.</p>' +
          '<h3>What-if scenarios</h3><div class="table-wrap"><table class="calc-table chart"><thead><tr><th>Final score</th><th>Course grade</th><th>Letter</th></tr></thead><tbody>' + scenRows + '</tbody></table></div>';
      },
      whatif: function () {
        var need = gradeNeeded(v('current'), v('desired'), v('remaining'));
        var proj = projectedGrade(v('current'), v('remaining'), v('expected'));
        if (need == null || proj == null) return resultBox(out, 'Enter your current grade and remaining weight', []);
        var wlines = [
          'If you average ' + fmt(v('expected'), 1) + '% on the remaining work, your final grade will be ' + fmt(proj) + '% (' + letterFor(proj) + ').',
          'To finish with ' + fmt(v('desired'), 1) + '%, you need to average ' + fmt(Math.max(0, need)) + '% on the remaining work.'];
        if (v('current') > 100 || v('expected') > 100 || proj > 100) wlines.push('A grade above 100% was entered. That is right only for extra credit; check for a typo.');
        resultBox(out, fmt(proj) + '% projected', wlines);
      },
      easyGrader: function () {
        var total = v('total'), count = v('count'), mode = s('mode'), scale = s('scale');
        var custom = { A: v('customA'), B: v('customB'), C: v('customC'), D: v('customD') };
        if (scale === 'custom' && ![custom.A, custom.B, custom.C, custom.D].every(isFinite))
          return resultBox(out, 'Enter custom A, B, C and D cut-offs', ['Or switch back to the plain, plus/minus or 7-point scale.']);
        var r = easyGraderCalc(total, count, mode, scale, custom, s('roundUp') === 'round');
        if (!r) return resultBox(out, 'Enter total questions (1–1000) and a count within the total', []);
        var dec = parseInt(s('decimals'), 10) || 0;
        var step = parseFloat(s('step')) || 1;
        function letterAt(wrong) {
          var pct = (total - wrong) / total * 100;
          return letterForScale(s('roundUp') === 'round' ? Math.round(pct) : pct, scale, custom);
        }
        var lines = [fmt(r.correct, 1) + ' correct, ' + fmt(r.wrong, 1) + ' wrong out of ' + fmt(total, 0),
          'Letter: <strong>' + r.letter + '</strong> on the chosen scale · plain ' + r.plainLetter + ' · plus/minus ' + r.plusMinusLetter +
          ' · GPA points ' + fmt(r.gpaPoints, 1),
          'Each question is worth ' + fmt(r.eachWorth, 2) + ' percentage points.',
          'Miss budget on this scale: A up to ' + r.missBudget.A + ' wrong, B up to ' + r.missBudget.B +
            ', C up to ' + r.missBudget.C + ', D up to ' + r.missBudget.D + '.'];
        if (r.wrong - step >= 0) lines.push(fmt(step, 1) + ' fewer wrong would be ' + letterAt(r.wrong - step) + '.');
        if (r.wrong + step <= total) lines.push(fmt(step, 1) + ' more wrong would be ' + letterAt(r.wrong + step) + '.');
        lines.push(s('roundUp') === 'round' ? 'Rounding rule: percentage rounded up at .5 before the letter is chosen.'
                                            : 'Rounding rule: letter chosen from the exact percentage; display is rounded.');
        resultBox(out, fixedHalfUp(r.pct, dec) + '%  (' + r.letter + ')', lines);
        var rows = '', rowCount = Math.floor(total / step) + 1;
        for (var i = 0; i < rowCount && i <= 2000; i++) {
          var w = Math.round(i * step * 10) / 10;
          var p = (total - w) / total * 100;
          rows += '<tr' + (Math.abs(w - r.wrong) < 1e-9 ? ' class="hl"' : '') + '><td>' + fmt(w, 1) + '</td><td>' + fmt(total - w, 1) +
            '</td><td>' + fixedHalfUp(p, dec) + '%</td><td>' + letterAt(w) + '</td></tr>';
        }
        extra.innerHTML = '<h3>Grading chart for ' + fmt(total, 0) + ' questions</h3><div class="table-wrap"><table class="calc-table chart">' +
          '<thead><tr><th>Wrong</th><th>Correct</th><th>Grade</th><th>Letter</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      },
      quiz: function () {
        var pct = percentOf(v('correct'), v('total'));
        if (pct == null) return resultBox(out, 'Enter correct answers and total questions', []);
        resultBox(out, fmt(pct, 1) + '%  (' + letterFor(pct) + ')',
          [v('correct') > v('total') ? fmt(v('correct') - v('total'), 1) + ' bonus points above the total of ' + fmt(v('total'), 0) + ' questions. Above 100% is extra credit; check whether your teacher caps it at 100%.'
            : fmt(v('total') - v('correct'), 1) + ' wrong out of ' + fmt(v('total'), 0) + ' questions']);
      },
      testScore: function () {
        var pct = percentOf(v('earned'), v('possible'));
        if (pct == null) return resultBox(out, 'Enter ' + lowerFirst(fieldLabel('earned', 'points earned')) +
          ' and ' + lowerFirst(fieldLabel('possible', 'points possible')), []);
        var lines = ['Letter grade: <strong>' + letterFor(pct) + '</strong> on the plus/minus scale.',
          (v('earned') > v('possible')
            ? fmt(v('earned') - v('possible'), 1) + ' bonus ' + pointWord(v('earned') - v('possible')) + ' above the total.'
            : 'You missed ' + fmt(v('possible') - v('earned'), 1) + ' ' + pointWord(v('possible') - v('earned')) + '.')];
        var next = LETTER_FLOORS.filter(function (lf) { return lf[1] > pct; }).pop();
        if (next) {
          var needPts = next[1] / 100 * v('possible') - v('earned');
          if (needPts > 0) lines.push(fmt(needPts, 2) + ' more ' + pointWord(needPts, 2) +
            ' reaches ' + next[0] + ' (' + next[1] + '%).');
        }
        if (pct > 100) lines.push('Above 100% is extra credit; check whether your teacher caps it at 100%, and check for a typo.');
        if (v('possible') > 0) lines.push('Each point is worth ' + fmt(100 / v('possible'), 2) +
          ' percentage ' + pointWord(100 / v('possible'), 2) + '.');
        var missA = Math.floor(v('possible') - 0.90 * v('possible'));
        if (isFinite(missA) && missA >= 0) lines.push('Can-miss budget: up to ' + fmt(missA, 0) + ' ' +
          pointWord(missA, 0) + ' missed keeps 90% (A- floor) on this total.');
        resultBox(out, fmt(pct, 2) + '%', lines);
      },
      assignment: function () {
        var pct = percentOf(v('earned'), v('possible'));
        if (pct == null) return resultBox(out, 'Enter points earned and points possible', []);
        var lines = ['Letter grade: <strong>' + letterFor(pct) + '</strong>'];
        if (pct > 100) lines.push('Above 100% is extra credit; check whether your teacher caps it at 100%, and check for a typo.');
        if (isFinite(v('weight')) && v('weight') > 0)
          lines.push('This assignment adds ' + fmt(Math.min(pct, 100) * v('weight') / 100) + ' percentage points to your course grade (out of ' + fmt(v('weight'), 1) + ' possible).');
        resultBox(out, fmt(pct, 1) + '%', lines);
      },
      curve: function () {
        var method = s('method');
        var curved = curveScore(v('score'), method, { highest: v('highest'), classAverage: v('average'), targetAverage: v('target') });
        if (curved == null) return resultBox(out, 'Enter your score and the curve details', []);
        resultBox(out, fmt(curved, 1) + '%  (' + letterFor(curved) + ')',
          ['Original score: ' + fmt(v('score'), 1) + '% (' + letterFor(v('score')) + ')']);
      },
      letter: function () {
        var p = v('percent');
        if (!isFinite(p) || p < 0) return resultBox(out, 'Enter a percentage from 0 up', []);
        resultBox(out, letterFor(p), ['GPA points: ' + fmt(pointsForPercent(p), 1) + ' on a 4.0 scale' + (p > 100 ? ' · Above 100% is extra credit.' : '')]);
      },
      gpaPercent: function () {
        var scale = num(s('scale'));
        if (!isFinite(v('gpa')) || v('gpa') < 0 || v('gpa') > scale) return resultBox(out, 'Enter a GPA from 0 to ' + fmt(scale, 1) + ' on that scale', []);
        var pct = percentOf(v('gpa'), scale);
        resultBox(out, fmt(pct, 1) + '%', ['Based on a ' + fixedHalfUp(scale, 1) + ' GPA scale. Schools convert GPA to percentage differently, so check your school policy for official conversions.']);
      },
      ibTotal: function () {
        var grades = [v('s1'), v('s2'), v('s3'), v('s4'), v('s5'), v('s6')];
        var r = ibTotal(grades, v('bonus'));
        if (!r) return resultBox(out, 'Enter six subject grades (1 to 7) and bonus points (0 to 3)', []);
        var lines = ['Subject points: ' + r.subjects + ' of 42', 'TOK / EE bonus points: ' + fmt(r.bonus, 0) + ' of 3'];
        lines.push(r.total >= 24 ? 'That is at or above the 24-point diploma minimum (other diploma conditions also apply).'
                                 : 'That is below the 24-point diploma minimum.');
        if (grades.some(function (g) { return g === 1; })) lines.push('Warning: a grade 1 in any subject is a failing condition for the diploma, whatever the total.');
        if (grades.filter(function (g) { return g === 2; }).length > 2) lines.push('Warning: more than two grade 2s is a failing condition for the diploma.');
        if (grades.filter(function (g) { return g <= 3; }).length > 3) lines.push('Warning: more than three grades of 3 or below is a failing condition for the diploma.');
        resultBox(out, r.total + ' / 45', lines);
      },
      gradingScale: function () {
        var total = v('total'), passing = v('passing');
        if (!isFinite(total) || total <= 0 || Math.floor(total) !== total) return resultBox(out, 'Enter a whole-number total of points or questions', []);
        var rows = gradingScaleRows(total);
        if (!rows) return resultBox(out, 'Enter the total points or questions', []);
        if (isFinite(passing) && (passing < 0 || passing > 100)) return resultBox(out, 'Passing grade must be 0 to 100%', []);
        var passScore = isFinite(passing) ? Math.ceil(total * passing / 100) : null;
        var lines = ['A grade (93%+) starts at ' + Math.ceil(total * 0.93) + ' points'];
        if (passScore != null) lines.push('Minimum passing score at ' + fmt(passing, 0) + '%: <strong>' + passScore + '</strong> points');
        resultBox(out, 'Grading scale for ' + fmt(total, 0) + ' points', lines);
        var body = rows.map(function (r) {
          return '<tr' + (passScore != null && r.score === passScore ? ' class="hl"' : '') + '><td>' + r.score + '</td><td>' +
            fmt(r.percent, 1) + '%</td><td>' + r.letter + '</td></tr>';
        }).join('');
        extra.innerHTML = '<h3>Grading scale chart</h3><div class="table-wrap"><table class="calc-table chart">' +
          '<thead><tr><th>Score</th><th>Percentage</th><th>Letter grade</th></tr></thead><tbody>' + body + '</tbody></table></div>';
      },
      gradeScale: function () {
        var type = s('scale'), pct = v('percent');
        var r = gradeScaleLookup(pct, type);
        if (!r) return resultBox(out, 'Enter a percentage', []);
        var plainL = pct >= 90 ? 'A' : pct >= 80 ? 'B' : pct >= 70 ? 'C' : pct >= 60 ? 'D' : 'F';
        var scaleName = type === 'ten' ? '10-point' : type === 'seven' ? '7-point' : 'Plus/minus';
        var allThree = ['plusminus','ten','seven'].map(function (t) { var rr = gradeScaleLookup(pct, t); return (t === 'ten' ? '10-point' : t === 'seven' ? '7-point' : 'Plus/minus') + ': ' + rr.letter + ' (' + fmt(rr.points, 1) + ' points)'; }).join(' · ');
        resultBox(out, fmt(pct, 1) + '% = ' + r.letter, [scaleName + ' GPA points: ' + fmt(r.points, 1) + ' on a 4.0 scale · Plain 10-point letter: ' + plainL + (pct > 100 ? ' · Above 100% is extra credit.' : ''), 'All three scales: ' + allThree]);
        var body = gradeScaleRows(type).map(function (row) {
          var rangeTxt = row[0] === 0 ? 'below ' + (row[1] + 1) : (gradeScaleRows(type).indexOf(row) === 0 ? row[0] + ' and above' : row[0] + ' to below ' + (row[1] + 1));
          return '<tr' + (row[2] === r.letter ? ' class="hl"' : '') + '><td>' + rangeTxt + '%</td><td>' +
            row[2] + '</td><td>' + fmt(row[3], 1) + '</td></tr>';
        }).join('');
        extra.innerHTML = '<h3>Grade scale chart</h3><div class="table-wrap"><table class="calc-table chart">' +
          '<thead><tr><th>Percentage range</th><th>Letter grade</th><th>GPA points</th></tr></thead><tbody>' + body + '</tbody></table></div>';
      },
      apScore: function () {
        var r = apScoreEstimate(v('mcq'), v('mcqTotal'), v('frq'), v('frqTotal'), v('mcqWeight'));
        if (!r) return resultBox(out, 'Enter your MCQ and free-response scores', []);
        var cuts = [70, 55, 40, 25], nextCut = null;
        for (var i = 0; i < cuts.length; i++) if (r.composite < cuts[i]) nextCut = cuts[i];
        var gap = nextCut == null ? 'Top estimated band. Keep a margin, official cutoffs move.'
          : fmt(nextCut - r.composite, 1) + ' composite points below the next estimated band (' + nextCut + '%).' +
            (nextCut - r.composite <= 3 ? ' Borderline: read it as between scores.' : '');
        resultBox(out, 'Estimated AP score: ' + r.score, [
          'Multiple choice: ' + fmt(r.mcqPct, 1) + '% · Free response: ' + fmt(r.frqPct, 1) + '%',
          'Weighted composite: ' + fmt(r.composite, 1) + '%',
          gap,
          'Rough estimate only, not subject-specific. Official boundaries vary by subject and year.']);
      },
      pctDecrease: function () {
        var r = percentageDecrease(v('start'), v('end'));
        if (!r) return resultBox(out, 'Enter a starting and ending value', []);
        var lines = ['Difference: ' + fmt(r.difference)];
        if (r.decrease < 0) lines.push('The ending value is higher, so this is actually a ' + fmt(Math.abs(r.decrease)) + '% increase.');
        resultBox(out, fmt(r.decrease) + '% decrease', lines);
      },
      ageGrade: function () {
        var r = gradeForAge(v('age'));
        if (!r) return resultBox(out, 'Enter the child\u2019s age', []);
        resultBox(out, 'Typically ' + r.grade, [
          'Based on being ' + r.age + ' years old around the school cutoff date (often September 1)' + (r.age > 5 && r.age < 18 ? ': ' + r.age + ' - 5 = ' + r.grade : '') + '.',
          'Turning ' + r.age + ' after the cutoff often means one grade lower. Cutoffs vary by state and district, so confirm with your local school.']);
        var body = '';
        for (var a = 5; a <= 18; a++) body += '<tr' + (a === r.age ? ' class="hl"' : '') + '><td>' + a + '</td><td>' + gradeForAge(a).grade + '</td></tr>';
        extra.innerHTML = '<h3>Age by grade chart</h3><div class="table-wrap"><table class="calc-table chart">' +
          '<thead><tr><th>Age at cutoff</th><th>Typical grade</th></tr></thead><tbody>' + body + '</tbody></table></div>';
      },
      pctOff: function () {
        var r = percentageOff(v('price'), v('percent'), v('tax'));
        if (!r) return resultBox(out, 'Enter a price and discount percentage', []);
        var lines = ['You save: $' + fixedHalfUp(r.savings, 2)];
        if (r.tax > 0) lines.push('Tax on sale price: $' + fixedHalfUp(r.tax, 2), 'Total with tax: <strong>$' + fixedHalfUp(r.total, 2) + '</strong>');
        resultBox(out, 'Sale price: $' + fixedHalfUp(r.salePrice, 2), lines);
      },
      zScore: function () {
        var r = zScoreCalc(v('x'), v('mean'), v('sd'));
        if (!r) return resultBox(out, 'Enter a score, mean and standard deviation', []);
        resultBox(out, 'z = ' + fmt(r.z, 3), [
          (r.percentile>99.99?'Percentile: > 99.99 (more than 99.99% of values fall below this score)':r.percentile<0.01?'Percentile: < 0.01 (fewer than 0.01% of values fall below this score)':'Percentile: ' + fmt(r.percentile, 2) + ' (about ' + fmt(r.percentile, 2) + '% of values fall below this score)'),
          'Area to the left: ' + (r.areaLeft>0.9999?'> 0.9999':r.areaLeft<0.0001?'< 0.0001':fmt(r.areaLeft, 4)) + ' · Area to the right: ' + (r.areaRight>0.9999?'> 0.9999':r.areaRight<0.0001?'< 0.0001':fmt(r.areaRight, 4))]);
      },
      actScore: function () {
        var secs=[v('english'),v('math'),v('reading'),v('science')];
        if (secs.some(function(x){return isFinite(x)&&Math.floor(x)!==x;})) return resultBox(out, 'ACT section scores are whole numbers from 1 to 36 (Science 0 if not taken)', []);
        var r = actComposite(v('english'), v('math'), v('reading'), v('science'));
        if (!r) return resultBox(out, 'Enter section scores from 1 to 36 (Science 0 if not taken)', []);
        var lines = ['Average of English, Math and Reading: ' + fmt(r.average)];
        if (v('science') > 0) lines.push('STEM score (Math and Science average, rounded): <strong>' + Math.round((v('math')+v('science'))/2) + '</strong>');
        if (r.fourSectionComposite != null) lines.push('Including Science (older four-section format), the composite would be ' + r.fourSectionComposite + '.');
        else lines.push('Science is optional and reported separately; leave it at 0 if you did not take it.');
        resultBox(out, 'ACT composite: ' + r.composite, lines);
      },
      winPct: function () {
        var r = s('tiesMode') === 'ignored' ? winPercentage(v('wins'), v('losses'), 0, false) : winPercentage(v('wins'), v('losses'), v('ties'), s('tiesMode') === 'half');
        if (!r) return resultBox(out, 'Enter wins, losses and ties', []);
        resultBox(out, fmt(r.percent, 1) + '% win percentage (' + fixedHalfUp(r.percent/100, 3).replace(/^0/, '') + ')', [
          'Record: ' + fmt(v('wins'), 0) + '–' + fmt(v('losses'), 0) + (v('ties') > 0 ? '–' + fmt(v('ties'), 0) : '') +
          ' over ' + fmt(r.games, 0) + ' games',
          s('tiesMode') === 'half' ? 'Ties count as half a win.' : s('tiesMode') === 'ignored' ? 'Ties are ignored: only wins and losses count.' : 'Ties count as games played but not as wins.']);
      },
      finalExam: function () {
        var cur=v('current'), wt=v('weight'), des=v('desired'), mx=isFinite(v('examMax'))?v('examMax'):100;
        if(!isFinite(cur)||!isFinite(des)||!isFinite(wt)||wt<=0||wt>100) return resultBox(out,'Enter your current grade, desired grade and final weight',['Check the syllabus grading breakdown.']);
        var banked=cur*(1-wt/100), needed=(des-banked)/(wt/100), floor=banked, ceiling=banked+mx*wt/100;
        var verdict=needed<=0?'Already secured':needed<=mx?'Reachable':'Out of reach';
        resultBox(out, fmt(Math.max(0,needed),1)+'% Needed', ['<strong>'+verdict+'</strong>. Banked points: '+fmt(banked,1)+'. Floor with 0: '+fmt(floor,1)+'% ('+letterFor(floor)+'). Ceiling with '+fmt(mx,0)+': '+fmt(ceiling,1)+'% ('+letterFor(ceiling)+').']);
        var rows=[97,93,90,87,83,80,77,73,70,67,63,60].map(function(c){var n=(c-banked)/(wt/100);return '<tr><td>'+c+'%+</td><td>'+(n<=0?'Already secured':n>mx?'Out of reach ('+fmt(n,1)+'%)':fmt(n,1)+'%')+'</td></tr>';}).join('');
        var scen=[0,50,60,70,80,90,100].map(function(sc){var cg=banked+sc*wt/100;return '<tr><td>'+sc+'%</td><td>'+fmt(cg,1)+'%</td><td>'+letterFor(cg)+'</td></tr>';}).join('');
        extra.innerHTML='<h3>What every grade takes</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Course grade</th><th>Final score needed</th></tr></thead><tbody>'+rows+'</tbody></table></div><h3>Scenarios</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Final score</th><th>Course grade</th><th>Letter</th></tr></thead><tbody>'+scen+'</tbody></table></div>';
      },
      letterScale: function () {
        var p=v('percent'); if(!isFinite(p)||p<0) return resultBox(out,'Enter a percentage from 0 up',[]);
        var used=s('rounding')==='wholeFirst'?Math.round(p):p;
        var bands=s('scale')==='plain'?[[90,'A',4],[80,'B',3],[70,'C',2],[60,'D',1],[0,'F',0]]:
          [[97,'A+',4],[93,'A',4],[90,'A-',s('scale')==='thirds'?3.67:3.7],[87,'B+',s('scale')==='thirds'?3.33:3.3],[83,'B',3],[80,'B-',s('scale')==='thirds'?2.67:2.7],[77,'C+',s('scale')==='thirds'?2.33:2.3],[73,'C',2],[70,'C-',s('scale')==='thirds'?1.67:1.7],[67,'D+',s('scale')==='thirds'?1.33:1.3],[63,'D',1],[60,'D-',s('scale')==='thirds'?0.67:0.7],[0,'F',0]];
        var hit=bands.filter(function(b){return used>=b[0];})[0];
        var plain=used>=90?'A':used>=80?'B':used>=70?'C':used>=60?'D':'F';
        var idx=bands.indexOf(hit), next=idx>0?bands[idx-1]:null;
        var bandTxt = hit[1]==='F' ? 'below '+bands[idx-1][0]+'%' : (next ? hit[0]+' to below '+next[0]+'%' : hit[0]+'% and above');
        resultBox(out, (Math.round(p*100)/100).toString()+'% = '+hit[1], ['GPA points: '+fmt(hit[2],2)+' · Band: '+bandTxt+' · Plain scale: '+plain+(next?(' · '+fmt(next[0]-used,1)+' points below the '+next[1]+' band'):'')+(s('rounding')==='wholeFirst'&&used!==p?(' · Rounded to '+fmt(used,0)+'% first; exact '+(Math.round(p*100)/100).toString()+'% without rounding is '+(bands.filter(function(b){return p>=b[0];})[0]||bands[bands.length-1])[1]):'')+(p>100?' · Above 100% is extra credit.':'')]);
      },
      gradeWeight: function () {
        var mode=s('mode'), cur=v('current'), score=v('score'), wt=v('weight'), target=v('target');
        var showGW={impact:['current','score','weight'],neededWeight:['current','score','target'],neededScore:['current','weight','target'],effectiveWeight:['categoryWeight','itemCount']}[mode]||[];
        ['current','score','weight','target','categoryWeight','itemCount'].forEach(function(id){
          var el=document.getElementById('f-'+id); if(el&&el.closest('label')) el.closest('label').style.display=showGW.indexOf(id)>-1?'':'none';});
        if(mode==='effectiveWeight'){var cw=v('categoryWeight'),n=v('itemCount');if(!isFinite(cw)||!isFinite(n)||n<=0||Math.floor(n)!==n)return resultBox(out,'Enter category weight and a whole-number item count',[]);
          return resultBox(out,fmt(cw/n,2)+'% effective weight',['Each of '+fmt(n,0)+' equal items in a '+fmt(cw,1)+'% category counts '+fmt(cw/n,2)+'% of the course.']);}
        if(!isFinite(cur)||!isFinite(score)||!isFinite(wt)||wt<0||wt>100) return resultBox(out,'Enter current grade, score and weight (0 to 100)',[]);
        if(mode==='neededWeight'){if(isFinite(target)&&target<=cur)return resultBox(out,'0% Weight Needed',['Already there: your current grade is at or above the target, so no positive weight is needed.']);
          if(score===cur)return resultBox(out,'Score equals current grade',['No weight changes the grade.']);
          if(score<=cur)return resultBox(out,'Not reachable',['A '+fmt(score,1)+'% score can only lower or hold an '+fmt(cur,1)+'% grade, so no weight on it reaches '+fmt(target,1)+'%.']);var nw=(target-cur)/(score-cur)*100;var verdict=nw>100?'Not possible: that would need over 100% weight.':'Possible at that weight.';return resultBox(out,fmt(Math.max(0,nw),1)+'% Weight Needed',['To move from '+fmt(cur,1)+'% to '+fmt(target,1)+'% with a '+fmt(score,1)+'% score.',verdict]);}
        if(mode==='neededScore'){if(wt<=0)return resultBox(out,'Weight must be above 0',[]);
          var ns=(target-cur*(1-wt/100))/(wt/100);var verdict2=ns<=0?'Already secured even with 0.':(ns>100?'Out of reach: needs over 100%.':'Reachable.');return resultBox(out,fmt(Math.max(0,ns),1)+'% Score Needed',['At '+fmt(wt,1)+'% weight to finish at '+fmt(target,1)+'%.',verdict2]);}
        var nw2=cur*(1-wt/100)+score*wt/100;
        resultBox(out,fmt(nw2,1)+'% new grade',['Move: '+fmt(nw2-cur,1)+' points · Contribution: '+fmt(score*wt/100,1)+' of '+fmt(wt,1)+' points · Letter: <strong>'+letterFor(nw2)+'</strong>']);
      },
      finalExamGrade: function () {
        var pct=percentOf(v('earned')+(isFinite(v('curvePoints'))?v('curvePoints'):0),v('possible'));
        if(pct==null)return resultBox(out,'Enter points earned and points possible',[]);
        var used=v('earned')+(isFinite(v('curvePoints'))?v('curvePoints'):0), poss=v('possible');
        var needA=Math.ceil(0.93*poss), needAm=Math.ceil(0.90*poss), need60=Math.ceil(0.60*poss);
        var lines=['Letter: <strong>'+letterFor(pct)+'</strong> plus/minus · '+(pct>=90?'A':pct>=80?'B':pct>=70?'C':pct>=60?'D':'F')+' plain',
          'Points needed: A <strong>'+needA+'</strong> · A- <strong>'+needAm+'</strong> · 60% <strong>'+need60+'</strong> of '+fmt(poss,0)+' points',
          'Miss budget for A-: <strong>'+fmt(Math.max(0,poss-needAm),0)+' points</strong>'+(used<needA?(' · '+fmt(needA-used,1)+' point'+(needA-used===1?'':'s')+' below an A'):' · A reached'),
          'Every letter: B+ <strong>'+Math.ceil(0.87*poss)+'</strong> · B <strong>'+Math.ceil(0.83*poss)+'</strong> · B- <strong>'+Math.ceil(0.80*poss)+'</strong> · C <strong>'+Math.ceil(0.73*poss)+'</strong> points',
          'Must-pass check: 60% needs <strong>'+need60+' points</strong> - you are '+(used>=need60?'<strong>above</strong> that line':'<strong>below</strong> that line')];
        if(isFinite(v('current'))&&isFinite(v('weight'))&&v('weight')>0){var cg=v('current')*(1-v('weight')/100)+pct*v('weight')/100;
          lines.push('Course grade with this final: <strong>'+fmt(cg,1)+'% ('+letterFor(cg)+')</strong>');
          if(isFinite(v('target')))lines.push('To finish at '+fmt(v('target'),1)+'%, the final needed '+fmt((v('target')-v('current')*(1-v('weight')/100))/(v('weight')/100),1)+'%.');}
        resultBox(out,fmt(pct,1)+'% on the final',lines);
      },
      gpaLetter: function () {
        var g=v('gpa'); if(!isFinite(g)||g<0)return resultBox(out,'Enter a GPA from 0.0 to 4.0',[]);
        if(g>4)return resultBox(out,'Above 4.0 needs its scale checked',['That is usually a weighted GPA (remove Honors and AP bonus points, then convert), or an A+ = 4.3 style unweighted scale, which needs that school table.']);
        var t=s('scale')==='thirds';
        if(g===4)return resultBox(out,'A/A+ average',['A and A+ both carry 4.0 points, so a 4.0 GPA is the ceiling for both.']);
        var bands=[['A',4],['A-',t?3.67:3.7],['B+',t?3.33:3.3],['B',3],['B-',t?2.67:2.7],['C+',t?2.33:2.3],['C',2],['C-',t?1.67:1.7],['D+',t?1.33:1.3],['D',1],['D-',t?0.67:0.7],['F',0]];
        var sorted=bands.slice().sort(function(a,b){return Math.abs(g-a[1])-Math.abs(g-b[1]);});
        var tie=Math.abs(Math.abs(g-sorted[0][1])-Math.abs(g-sorted[1][1]))<1e-9;
        var tiePair=tie?[sorted[0],sorted[1]].sort(function(a,b){return a[1]-b[1];}):null;
        resultBox(out,(tie?tiePair[0][0]+'/'+tiePair[1][0]:sorted[0][0])+' average',
          [tie?'Exactly halfway between '+sorted[0][0]+' ('+sorted[0][1]+') and '+sorted[1][0]+' ('+sorted[1][1]+').':
               fmt(Math.abs(g-sorted[0][1]),2)+' from the '+sorted[0][0]+' band value ('+sorted[0][1]+').']);
      },
      teacherGrade: function () {
        if(s('mode')==='stack'){var total=v('totalQuestions'),wrong=v('wrong');
          var pct=percentOf(total-wrong,total);
          if(pct==null||wrong<0||wrong>total)return resultBox(out,'Enter total questions and number wrong',[]);
          var each=100/total;
          return resultBox(out,fmt(pct,1)+'% ('+letterFor(pct)+')',[
            fmt(total-wrong,1)+' correct of '+fmt(total,0)+' · '+fmt(wrong,1)+' wrong',
            'Each question worth <strong>'+fmt(each,2)+' points</strong>',
            'One more wrong: <strong>'+fmt(Math.max(0,pct-each),1)+'%</strong> · one fewer wrong: <strong>'+fmt(Math.min(100,pct+each),1)+'%</strong>',
            'Reset only the wrong count for the next paper.']);}
        var cats=[['Homework',v('homeworkScore'),v('homeworkWeight')],['Quizzes',v('quizzesScore'),v('quizzesWeight')],['Tests',v('testsScore'),v('testsWeight')]];
        var rows=cats.map(function(c){return {grade:c[1],weight:c[2]};});
        var r=weightedAverage(rows); if(!r)return resultBox(out,'Enter category averages and weights',[]);
        var banked=r.average*r.totalWeight/100;
        var lines=['Letter grade: <strong>'+letterFor(r.average)+'</strong> · based on <strong>'+fmt(r.totalWeight,1)+'%</strong> of the grade',
          'Working: '+cats.filter(function(c){return isFinite(c[1])&&isFinite(c[2])&&c[2]>0;}).map(function(c){return c[0]+' '+fmt(c[1],1)+' x '+fmt(c[2],0)+'% = '+fmt(c[1]*c[2]/100,1);}).join(' + ')+' = <strong>'+fmt(banked,1)+' points</strong>'];
        if(isFinite(v('remainingWeight'))&&v('remainingWeight')>0&&isFinite(v('target'))){
          var need=(v('target')*(r.totalWeight+v('remainingWeight'))-r.average*r.totalWeight)/v('remainingWeight');
          var verdict=need<=0?'Secured: already certain even with 0 on the rest.':(need>100?'Out of Reach: needs over 100% on what is left. Aim for the next letter down.':'Reachable with steady work.');
          lines.push('Average needed on remaining '+fmt(v('remainingWeight'),0)+'% for '+fmt(v('target'),1)+'%: <strong>'+fmt(need,2)+'%</strong>');
          lines.push(verdict);}
        resultBox(out,fmt(r.average,1)+'%',lines);
      },
      gradebook: function () {
        var cats=[['Homework',v('homeworkEarned'),v('homeworkPossible'),v('homeworkWeight')],['Quizzes',v('quizzesEarned'),v('quizzesPossible'),v('quizzesWeight')],['Tests',v('testsEarned'),v('testsPossible'),v('testsWeight')]];
        var total=0,tw=0,lines=[];
        cats.forEach(function(c){var p=percentOf(c[1],c[2]);if(p!=null&&isFinite(c[3])){total+=p*c[3]/100;tw+=c[3];lines.push(c[0]+': '+fmt(p,1)+'% at '+fmt(c[3],0)+'% weight adds '+fmt(p*c[3]/100,1)+' points');}});
        if(tw<=0)return resultBox(out,'Enter category points and weights',[]);
        var grade=total/(tw/100);
        var rawFinals=(s('classFinals')||'').split(',').map(function(x){return x.trim();}).filter(Boolean);
        if(rawFinals.some(function(x){return !isFinite(num(x));}))return resultBox(out,'Class finals must be numbers separated by commas',[]);
        var finals=rawFinals.map(function(x){return num(x);}).filter(isFinite).sort(function(a,b){return a-b;});
        if(finals.length){var mean=finals.reduce(function(a,b){return a+b;},0)/finals.length;
          var med=finals.length%2?finals[(finals.length-1)/2]:(finals[finals.length/2-1]+finals[finals.length/2])/2;
          lines.push('Class finals mean '+fmt(mean,1)+'%, median '+fmt(med,1)+'% over '+finals.length+' students');
          if(finals.some(function(x){return x>100;}))lines.push('Note: a class final above 100% was entered; check for extra credit or a typo.');}
        lines.push('Letter grade: <strong>'+letterFor(grade)+'</strong> · based on '+fmt(tw,1)+'% weight entered');
        resultBox(out,fmt(grade,2)+'%',lines);
      },
      gradeConversion: function () {
        var mode=s('mode');
        var show={percent:['value'],letter:['letter'],scale:['value','sourceMax','targetMax'],ects:['ects']}[mode]||['value'];
        ['value','letter','sourceMax','targetMax','ects'].forEach(function(id){
          var el=document.getElementById('f-'+id); if(el&&el.closest('label')) el.closest('label').style.display=show.indexOf(id)>-1?'':'none';});
        if(mode==='letter'){var L=s('letter'),pts=GRADE_POINTS[L];if(pts==null)return resultBox(out,'Choose a letter grade',[]);
          var bands={'A+':'97 and above','A':'93 to below 97','A-':'90 to below 93','B+':'87 to below 90','B':'83 to below 87','B-':'80 to below 83','C+':'77 to below 80','C':'73 to below 77','C-':'70 to below 73','D+':'67 to below 70','D':'63 to below 67','D-':'60 to below 63','F':'below 60'};
          var bonus=L==='F'?0:1, hon=L==='F'?0:0.5;
          return resultBox(out,L+' = '+fmt(pts,1)+' GPA points',
            ['Percentage band: '+bands[L]+'% on the common plus/minus scale.',
             'AP weighted: '+fmt(pts+bonus,1)+' · Honors weighted: '+fmt(pts+hon,1)+(L==='A+'?' · 4.3-scale value: 4.3':'')+(L==='F'?' · An F never receives a bonus.':'')]);}
        if(mode==='scale'){var val=v('value'),sm=v('sourceMax'),tm=v('targetMax');
          if(!isFinite(val)||!isFinite(sm)||!isFinite(tm)||sm<=0||tm<=0)return resultBox(out,'Enter value and both scale maximums above 0',[]);
          if(val<0||val>sm)return resultBox(out,'Value must be 0 to '+fmt(sm,1)+' on that scale',[]);
          var lines=['Proportional estimate only. Official conversion tables differ by institution.'];
          if(sm===5&&tm===4)lines.push('Weighted range: '+fmt(Math.max(0,val-1),1)+' to '+fmt(Math.min(4,val),1)+' unweighted, depending on course mix. Re-average course by course without bonuses for the exact figure.');
          return resultBox(out,fmt(val/sm*tm,2)+' on a '+fmt(tm,1)+' scale',lines);}
        if(mode==='ects'){var map={A:'A (excellent)',B:'B (very good)',C:'C (good)',D:'D (satisfactory)',E:'E (sufficient)',FX:'FX (fail, some work required)',F:'F (fail)'};
          var ectsRange={A:'about 3.7 to 4.0 territory',B:'about 3.3 to 3.7 territory',C:'about 2.7 to 3.3 territory',D:'about 2.3 to 2.7 territory',E:'about 2.0 to 2.3 territory',FX:'below 2.0 territory',F:'below 2.0 territory'};
          return resultBox(out,'ECTS '+s('ects'),[map[s('ects')]||'','Labelled orientation range only: '+s('ects')+' sits in '+ectsRange[s('ects')]+' on a 4.0 scale. There is no universal ECTS to GPA or percentage conversion; institutions publish their own tables.']);}
        var p=v('value');if(!isFinite(p)||p<0)return resultBox(out,'Enter a percentage from 0 up',[]);
        resultBox(out,fmt(p,1)+'% = '+letterFor(p)+' = '+fmt(pointsForPercent(p),1)+' GPA points',
          ['Exact band value on the common plus/minus scale.'+(p>100?' Above 100% is extra credit.':''),
           'Proportional estimate: '+fmt(Math.min(4,p/25),2)+(p>100?' (capped at 4.0; above 100% is extra credit)':'')+' (labelled estimate, not the band value).']);
      },
      cgpaPercent: function () {
        var cg=v('cgpa'),rule=s('rule');
        if(!isFinite(cg)||cg<0||cg>10)return resultBox(out,'Enter a CGPA from 0 to 10',[]);
        var mult=9.5,off=0,label='CBSE indicative (x 9.5)';
        if(rule==='times-10'){mult=10;label='x 10 rule';}
        if(rule==='minus-0.75-times-10'){mult=10;off=0.75;label='example offset rule (CGPA - 0.75) x 10';}
        if(rule==='minus-0.5-times-10'){mult=10;off=0.5;label='example offset rule (CGPA - 0.5) x 10';}
        if(rule==='custom'){mult=v('customMultiplier');off=isFinite(v('customOffset'))?v('customOffset'):0;label='your custom rule: (CGPA - '+fmt(off,2)+') x '+fmt(mult,2);if(off<-2||off>2)return resultBox(out,'Custom offset must be between -2 and 2',['Check your institution rule; a larger offset is almost certainly a typing error.']);}
        if(!isFinite(mult)||mult<=0)return resultBox(out,'Enter a custom multiplier above 0',[]);
        var pct=(cg-off)*mult, lines=['Rule: '+label+'. No universal CGPA to percentage formula exists; use your institution rule.'];
        if(isFinite(v('reversePercent')))lines.push('Reverse: '+fmt(v('reversePercent'),1)+'% is '+fmt(v('reversePercent')/mult+off,2)+' CGPA under the same rule.');
        if(pct>100)lines.push('That is above 100%, so check the rule and CGPA before reporting it.');
        if(isFinite(v('reversePercent'))&&(v('reversePercent')/mult+off)>10)lines.push('Reverse result is above 10 CGPA, outside the 10-point scale.');
        if(pct<0)return resultBox(out,'Below this rule usable range',['That CGPA is below the offset in '+label+', so the rule gives no usable percentage. Use your institution rule.']);
        resultBox(out,fmt(pct,2)+'%',lines);
      },
      apCalc: function () {
        var fmtSel=s('format'), total=(fmtSel==='earlier-45'||fmtSel==='45')?45:42;
        var mcq=v('mcqCorrect'), frq=[v('frq1'),v('frq2'),v('frq3'),v('frq4'),v('frq5'),v('frq6')];
        if(!isFinite(mcq)||mcq<0||mcq>total||Math.floor(mcq)!==mcq||frq.some(function(x){return !isFinite(x)||x<0||x>9||Math.floor(x)!==x;}))
          return resultBox(out,'Enter MCQ correct (0 to '+total+') and whole FRQ points (0 to 9 each)',[]);
        var frqTotal=frq.reduce(function(a,b){return a+b;},0);
        var comp=mcq/total*50+frqTotal/54*50;
        var bc=s('exam')==='bc';
        var lines5=bc?[[63,5,'extremely well qualified'],[52,4,'very well qualified'],[39,3,'qualified'],[32,2,'possibly qualified'],[0,1,'no recommendation']]
                     :[[64.8,5,'extremely well qualified'],[48.1,4,'very well qualified'],[35.2,3,'qualified'],[25,2,'possibly qualified'],[0,1,'no recommendation']];
        var hit=lines5.filter(function(l){return comp>=l[0];})[0];
        var idx=lines5.indexOf(hit), next=idx>0?lines5[idx-1]:null;
        var examLabel=bc?'BC':'AB';
        var lines=['Composite: '+fmt(comp,2)+' of 100 (MCQ '+fmt(mcq/total*50,2)+' + FRQ '+fmt(frqTotal/54*50,2)+')',
          'Unofficial estimate: unsourced planning lines, not a College Board cutoff. Estimated '+examLabel+' '+hit[1]+' line used here: '+fmt(hit[0],hit[0]%1?1:0)+' composite.'];
        if(next){var gap=next[0]-comp,extraMcq=Math.ceil(gap/(50/total)),extraFrq=Math.ceil(gap/(50/54));
          lines.push(fmt(gap,2)+' composite point'+(gap===1?'':'s')+' below the estimated '+examLabel+' '+next[1]+' line ('+fmt(next[0],next[0]%1?1:0)+'), about '+extraMcq+' more MCQ or '+extraFrq+' more FRQ point'+(extraFrq===1?'':'s')+'.'+(gap<=3?' Borderline: read it as between scores.':''));}
        else if(comp-hit[0]<=3)lines.push('Borderline above the estimated '+examLabel+' '+hit[1]+' line ('+fmt(hit[0],hit[0]%1?1:0)+'): read it as between scores.');
        resultBox(out,'Estimated AP score: '+hit[1]+' ('+hit[2]+')',lines);
      },
      bowling: function () {
        var notation=(s('game')||'').trim().toUpperCase();
        var tokens=notation.split(/\s+/).filter(Boolean);
        if(tokens.length!==10)return resultBox(out,'Enter 10 frames, separated by spaces',['Example: X 7/ 9- X -8 8/ -6 X X X81']);
        function balls(tok,frame){
          var out=[];
          for(var i=0;i<tok.length;i++){var c=tok[i];
            if(c==='X')out.push(10);
            else if(c==='/'){if(!out.length||out[out.length-1]===10)return null;out.push(10-out[out.length-1]);}
            else if(c==='-'||c==='\u2013'||c==='F')out.push(0);
            else if(/[0-9]/.test(c))out.push(parseInt(c,10));
            else return null;}
          return out;
        }
        var frames=[],flat=[];
        for(var f=0;f<10;f++){var b=balls(tokens[f],f);if(!b)return resultBox(out,'Check frame '+(f+1)+' notation',[]);
          if(f<9){if(b[0]===10&&b.length!==1)return resultBox(out,'Frame '+(f+1)+': a strike is one ball (X)',[]);
            if(b[0]<10&&(b.length!==2||b[0]+b[1]>10))return resultBox(out,'Frame '+(f+1)+': two balls, at most 10 pins',[]);}
          else{if(b.length<2||b.length>3)return resultBox(out,'10th frame needs 2 or 3 balls',[]);
            if((b[0]===10||b[0]+b[1]===10)&&b.length!==3)return resultBox(out,'10th frame: a strike or spare needs a fill ball (3 balls total)',[]);
            if(b[0]<10&&b[0]+b[1]>10)return resultBox(out,'10th frame: first two balls at most 10 pins',[]);
            if(b[0]<10&&b[0]+b[1]<10&&b.length===3)return resultBox(out,'10th frame: an open frame ends the game',[]);
            if(tokens[9].length===3&&tokens[9][2]==='/'&&b[0]<10)return resultBox(out,'10th frame: after a spare the fill ball is on a fresh rack, so write the pins (for example 7/7), not /',[]);
            if(b[0]===10&&b[1]<10&&b.length===3&&b[1]+b[2]>10)return resultBox(out,'10th frame: after X then '+b[1]+', last ball is capped at '+(10-b[1]),[]);}
          frames.push(b);flat=flat.concat(b);}
        var total=0,running=[],pos=0,strikes=0,spares=0,opens=0;
        for(var i=0;i<10;i++){var fr=frames[i];
          if(i<9){if(fr[0]===10){strikes++;total+=10+flat[pos+1]+flat[pos+2];pos+=1;}
            else if(fr[0]+fr[1]===10){spares++;total+=10+flat[pos+2];pos+=2;}
            else{opens++;total+=fr[0]+fr[1];pos+=2;}}
          else{total+=fr.reduce(function(a,b){return a+b;},0);
            if(fr[0]===10)strikes++;else if(fr[0]+fr[1]===10)spares++;else opens++;}
          running.push(total);}
        var lines=['Running totals: '+running.join(', '),'Strikes '+strikes+' · Spares '+spares+' · Open frames '+opens];
        if((isFinite(v('totalPins'))&&Math.floor(v('totalPins'))!==v('totalPins'))||(isFinite(v('games'))&&Math.floor(v('games'))!==v('games')))lines.push('Total pins and games must be whole numbers for the average and handicap lines.');
        else if(isFinite(v('totalPins'))&&isFinite(v('games'))&&v('games')>0){var avg=Math.floor(v('totalPins')/v('games'));
          lines.push('Average: '+avg+' ('+fmt(v('totalPins'),0)+' pins over '+fmt(v('games'),0)+' games)');
          if(isFinite(v('basis'))&&isFinite(v('handicapPercent'))){var hcp=Math.max(0,Math.floor(v('handicapPercent')/100*(v('basis')-avg)));
            lines.push('Handicap: '+hcp+' pins · Handicap total: '+(total+hcp));}}
        resultBox(out,total+(total===300?', perfect game':''),lines);
      },
      averagePercentage: function () {
        var all=[[v('percent1'),v('weight1')],[v('percent2'),v('weight2')],[v('percent3'),v('weight3')]];
        if(all.some(function(r){return isFinite(r[0])&&r[0]<0;}))
          return resultBox(out,'Percentages cannot be negative', ['Enter percentages from 0 up. A negative value is a change measure, not a share of a group, so it is not averaged here.']);
        var flagged=all.map(function(r,i){return isFinite(r[1])&&r[1]>0&&!isFinite(r[0])?i+1:0;}).filter(Boolean);
        var rows=all.filter(function(r){return isFinite(r[0])&&isFinite(r[1])&&r[1]>0;});
        if(!rows.length)return resultBox(out,'Enter percentages with weights above 0',
          flagged.length?['Row '+flagged.join(', ')+' has a weight but no percentage, so it was left out. Enter its percentage to include it.']:[]);
        var simple=rows.reduce(function(a,r){return a+r[0];},0)/rows.length;
        var weighted=rows.reduce(function(a,r){return a+r[0]*r[1];},0)/rows.reduce(function(a,r){return a+r[1];},0);
        var gap=Math.abs(weighted-simple);
        var lines=['Simple average: '+fmt(simple,2)+'% · Gap: '+fmt(gap,2)+(fixedHalfUp(gap,2)==='1.00'?' percentage point':' percentage points'),
           'Use the weighted figure when groups, points or credits differ in size.'];
        if(flagged.length)lines.push('Row '+flagged.join(', ')+' has a weight but no percentage, so it was left out. Enter its percentage to include it.');
        resultBox(out,fmt(weighted,2)+'% weighted average',lines);
      },
      psatScore: function () {
        var showPsat=s('mode')==='exact'?['rwScore','mathScore']:['rwCorrect','mathCorrect'];
        ['rwCorrect','mathCorrect','rwScore','mathScore'].forEach(function(id){var el=document.getElementById('f-'+id);if(el&&el.closest('label'))el.closest('label').style.display=showPsat.indexOf(id)>-1?'':'none';});
        if(s('mode')==='exact'){var rw=v('rwScore'),ma=v('mathScore');
          if(!isFinite(rw)||!isFinite(ma)||rw<160||rw>760||ma<160||ma>760||rw%10!==0||ma%10!==0)return resultBox(out,'Enter official section scores from 160 to 760, in 10-point steps',[]);
          return resultBox(out,'Total '+(rw+ma),['Selection Index: '+fmt((2*rw+ma)/10,0),'Exact from the section scores you entered.']);}
        var rc=v('rwCorrect'),mc=v('mathCorrect');
        if(!isFinite(rc)||!isFinite(mc)||rc<0||rc>54||mc<0||mc>44||Math.floor(rc)!==rc||Math.floor(mc)!==mc)return resultBox(out,'Enter whole questions correct: Reading and Writing 0 to 54, Math 0 to 44',[]);
        var rwEst=Math.round((160+rc/54*600)/10)*10, maEst=Math.round((160+mc/44*600)/10)*10;
        resultBox(out,'Estimated total '+(rwEst+maEst),
          ['Reading and Writing about '+rwEst+' (about '+Math.max(160,rwEst-30)+' to '+Math.min(760,rwEst+30)+') · Math about '+maEst+' (about '+Math.max(160,maEst-30)+' to '+Math.min(760,maEst+30)+')',
           'Estimated total range: about '+Math.max(320,rwEst+maEst-60)+' to '+Math.min(1520,rwEst+maEst+60)+' · Estimated Selection Index: '+fmt((2*rwEst+maEst)/10,0)+' (about '+Math.max(48,Math.round((2*rwEst+maEst)/10)-9)+' to '+Math.min(228,Math.round((2*rwEst+maEst)/10)+9)+')',
           'Unofficial estimate. The digital PSAT is adaptive, so raw correct does not map to one official score.']);
      },
      gradeChart: function () {
        var p=v('percent');if(!isFinite(p)||p<0)return resultBox(out,'Enter a percentage from 0 up',[]);
        var used=s('rounding')==='round'?Math.round(p):p;
        var letter=s('scale')==='plain'?(used>=90?'A':used>=80?'B':used>=70?'C':used>=60?'D':'F'):letterFor(used);
        var rev=s('letter');
        var ranges={'A+':'97% and above','A':'93% to below 97%','A-':'90% to below 93%','B+':'87% to below 90%','B':'83% to below 87%','B-':'80% to below 83%','C+':'77% to below 80%','C':'73% to below 77%','C-':'70% to below 73%','D+':'67% to below 70%','D':'63% to below 67%','D-':'60% to below 63%','F':'below 60%'};
        var floors=[[97,'A+'],[93,'A'],[90,'A-'],[87,'B+'],[83,'B'],[80,'B-'],[77,'C+'],[73,'C'],[70,'C-'],[67,'D+'],[63,'D'],[60,'D-'],[0,'F']];
        var pm=letterFor(used), fi=floors.findIndex(function(r){return r[1]===pm;});
        var plainC=used>=90?'A':used>=80?'B':used>=70?'C':used>=60?'D':'F';
        var mids={'A+':98.5,'A':95,'A-':91.5,'B+':88.5,'B':85,'B-':81.5,'C+':78.5,'C':75,'C-':71.5,'D+':68.5,'D':65,'D-':61.5};
        var plainRanges={'A':'90% and above','B':'80% to below 90%','C':'70% to below 80%','D':'60% to below 70%','F':'below 60%'};
        var plainFloors=[[90,'A'],[80,'B'],[70,'C'],[60,'D'],[0,'F']];
        var pfi=plainFloors.findIndex(function(r){return r[1]===plainC;});
        var plainRev=rev.charAt(0);
        var clines=s('scale')==='plain'
          ? ['Plain-scale GPA points: '+fixedHalfUp(plainC==='A'?4:plainC==='B'?3:plainC==='C'?2:plainC==='D'?1:0,1)+' · Band: '+plainRanges[plainC]
             +(pfi>0?' · '+fmt(plainFloors[pfi-1][0]-used,1)+' points below the '+plainFloors[pfi-1][1]+' band':'')
             +(p>100?' · Above 100% is extra credit.':''),
             'Reverse lookup (plain chart): plain '+plainRev+' is the '+plainRanges[plainRev]+' range'
             +(rev!==plainRev?' — the plain chart has no '+rev+', so the plus/minus '+rev+' range ('+ranges[rev]+') sits inside plain '+plainRev+'.':'.')]
          : ['Plus/minus GPA points: '+fixedHalfUp(pointsForPercent(used),1)+' · Plain letter: '+plainC+' · Band: '+ranges[pm]
             +(fi>0?' · '+fmt(floors[fi-1][0]-used,1)+' points below the '+floors[fi-1][1]+' band':'')
             +(p>100?' · Above 100% is extra credit.':''),
             'Reverse lookup: '+rev+' is the '+ranges[rev]+' range on the plus/minus chart'
             +(mids[rev]?' (midpoint '+mids[rev]+'% for illustration, not an official conversion)':'')+'.'];
        if(s('rounding')==='round'&&used!==p)clines.push('Exact '+fmt(p,1)+'% is '+(s('scale')==='plain'?(p>=90?'A':p>=80?'B':p>=70?'C':p>=60?'D':'F'):letterFor(p))+'; rounded to '+fmt(used,0)+'% first it reads '+letter+'.');
        resultBox(out,fmt(p,1)+'% = '+letter,clines);
        var chartRows=s('scale')==='plain'?[[90,'A'],[80,'B'],[70,'C'],[60,'D'],[0,'F']]:[[97,'A+'],[93,'A'],[90,'A-'],[87,'B+'],[83,'B'],[80,'B-'],[77,'C+'],[73,'C'],[70,'C-'],[67,'D+'],[63,'D'],[60,'D-'],[0,'F']];
        var body=chartRows
          .map(function(r){var rng=s('scale')==='plain'?plainRanges[r[1]]:ranges[r[1]];var pts=s('scale')==='plain'?(r[1]==='A'?4:r[1]==='B'?3:r[1]==='C'?2:r[1]==='D'?1:0):GRADE_POINTS[r[1]];return '<tr'+(r[1]===letter?' class="hl"':'')+'><td>'+rng+'</td><td>'+r[1]+'</td><td>'+fixedHalfUp(pts,1)+'</td></tr>';}).join('');
        extra.innerHTML='<h3>Grade percentage chart</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Percentage</th><th>Letter</th><th>GPA points</th></tr></thead><tbody>'+body+'</tbody></table></div>';
      },
      marksCalc: function () {
        var subs=[['English Literature',v('s1Obtained'),v('s1Total')],['Mathematics',v('s2Obtained'),v('s2Total')],['Physics',v('s3Obtained'),v('s3Total')],['Art',v('s4Obtained'),v('s4Total')]];
        var obt=0,tot=0,lines=[],lostGross=0,aboveGross=0;
        subs.forEach(function(x){if(isFinite(x[1])&&isFinite(x[2])&&x[2]>0){obt+=x[1];tot+=x[2];
          lostGross+=Math.max(x[2]-x[1],0);aboveGross+=Math.max(x[1]-x[2],0);
          lines.push(x[0]+': '+fmt(x[1],1)+' of '+fmt(x[2],1)+' = '+fixedHalfUp(x[1]/x[2]*100,2)+'%'
            +(x[1]>x[2]?' ('+fmt(x[1]-x[2],1)+' marks above total: extra credit or a typo; 0 marks lost in this subject)'
                       :' ('+fmt(x[2]-x[1],1)+' marks lost)'));}});
        if(tot<=0)return resultBox(out,'Enter marks obtained and total marks',[]);
        var pct=obt/tot*100;
        if(s('gradeSystem')==='us')lines.push('Grade: <strong>'+letterFor(pct)+'</strong> ('+fixedHalfUp(pointsForPercent(pct),1)+' GPA points) on the US plus/minus example scale');
        if(s('gradeSystem')==='cbse-example')lines.push('Illustrative example band only (not a board grade): '+(pct>=91?'A1 range':pct>=81?'A2 range':pct>=71?'B1 range':pct>=61?'B2 range':pct>=51?'C1 range':pct>=41?'C2 range':pct>=33?'D range':'E range')+'. Check your board marksheet for the official grade.');
        lines.push('Marks lost: '+fmt(lostGross,1)
          +(aboveGross>0?' · Marks above subject totals (extra credit, not netted against marks lost): '+fmt(aboveGross,1):''));
        subs.forEach(function(x){if(isFinite(x[1])&&x[1]>0&&(!isFinite(x[2])||x[2]<=0))lines.push(x[0]+' has marks obtained but no total, so it was left out. Enter its total to include it.');});
        if(isFinite(v('targetPercent'))&&isFinite(v('remainingTotal'))){
          var need=Math.ceil(v('targetPercent')*(tot+v('remainingTotal'))/100-obt-1e-9);
          if(v('remainingTotal')>0){
            lines.push(need<=0?'Target already reached.':need>v('remainingTotal')?'Target needs '+need+' of '+fmt(v('remainingTotal'),0)+' remaining marks, more than available, so it is not reachable.':
              'Planner: score '+need+' of the remaining '+fmt(v('remainingTotal'),0)+' marks ('+fmt(need/v('remainingTotal')*100,1)+'%) to reach '+fmt(v('targetPercent'),1)+'%.');
          }else if(need<=0){
            lines.push('Target already reached: '+fmt(obt,1)+' of '+fmt(tot,1)+' meets the '+fmt(v('targetPercent'),1)+'% target, with no marks remaining.');
          }else{
            lines.push('Target not reachable: no marks remaining, and you are '+need+' marks short of the '+fmt(v('targetPercent'),1)+'% target (needed '+Math.ceil(v('targetPercent')*tot/100-1e-9)+' of '+fmt(tot,1)+', obtained '+fmt(obt,1)+').');
          }}
        resultBox(out,fmt(obt,1)+' of '+fmt(tot,1)+' = '+fixedHalfUp(pct,2)+'%',lines);
      },
      gapCalc: function () {
        var pace=v('paceMinutes')*60+v('paceSeconds'), grad=v('gradient');
        if(!isFinite(pace)||pace<=0||!isFinite(grad)||grad<-45||grad>45)return resultBox(out,'Enter a pace above 0 and gradient from -45% to +45%',[]);
        var i=grad/100, cr=155.4*Math.pow(i,5)-30.4*Math.pow(i,4)-43.3*Math.pow(i,3)+46.3*i*i+19.5*i+3.6;
        var outSec=s('direction')==='flatToSlope'?pace*cr/3.6:pace*3.6/cr;
        function paceFmt(sec){var m=Math.floor(sec/60),ss=Math.round(sec%60);if(ss===60){m++;ss=0;}return m+':'+(ss<10?'0':'')+ss;}
        var perMile=s('unit')==='km'?outSec*1.609344:outSec, perKm=s('unit')==='km'?outSec:outSec/1.609344;
        var headline=s('unit')==='km'?paceFmt(perKm)+' per kilometre':paceFmt(perMile)+' per mile';
        var label=grad===0?'Flat pace at 0% gradient, unchanged: '
          :s('direction')==='flatToSlope'?'Slope pace at '+(grad>0?'+':'')+fmt(grad,1)+'% gradient at the same effort: '
          :'Grade adjusted pace (flat equivalent): ';
        resultBox(out,headline,
          [label+paceFmt(perMile)+' per mile · '+paceFmt(perKm)+' per kilometre',
           'Energy cost '+fmt(cr,2)+' J/kg/m, '+fmt(cr/3.6,2)+'x flat cost (Minetti et al. 2002). '+(s('direction')==='flatToSlope'?'That slope pace is the pace to run at the same effort.':'Effort equivalence, not a holdable pace.')]);
      },
      percentGpa: function () {
        var p=v('percent');if(!isFinite(p)||p<0)return resultBox(out,'Enter a percentage from 0 up',[]);
        var pts=pointsForPercent(p), linear=Math.min(4,p/25);
        var head=s('method')==='linear'?fixedHalfUp(linear,2)+' GPA (linear estimate)':fixedHalfUp(pts,1)+' GPA points';
        var floors=[[97,'A+'],[93,'A'],[90,'A-'],[87,'B+'],[83,'B'],[80,'B-'],[77,'C+'],[73,'C'],[70,'C-'],[67,'D+'],[63,'D'],[60,'D-'],[0,'F']];
        var fi=floors.findIndex(function(r){return r[1]===letterFor(p);});
        var glines=['Letter mapping: '+fmt(p,1)+'% = '+letterFor(p)+' = '+fixedHalfUp(pts,1)+' GPA points.',
          'Linear estimate: '+fixedHalfUp(linear,2)+(p>100?' (capped at 4.0; above 100% is extra credit)':'')+' (labelled estimate, not an official conversion).'];
        if(fi>0){var toNext=floors[fi-1][0]-p;glines.push(fmt(toNext,1)+(fixedHalfUp(toNext,1)==='1.0'?' percentage point':' percentage points')+' to the next letter band ('+floors[fi-1][1]+' at '+floors[fi-1][0]+'%).');}
        if(letterFor(p)!=='F'){var cushion=p-floors[fi][0];glines.push(fmt(cushion,1)+(fixedHalfUp(cushion,1)==='1.0'?' point':' points')+' above the '+letterFor(p)+' floor (cushion).');}
        resultBox(out,head,glines);
      },
      percentGrade: function () {
        var p=v('percent');if(!isFinite(p)||p<0)return resultBox(out,'Enter a percentage from 0 up',[]);
        var pm=letterFor(p), plain=p>=90?'A':p>=80?'B':p>=70?'C':p>=60?'D':'F';
        var head=s('scale')==='plain'?plain:pm;
        var floors=[[97,'A+'],[93,'A'],[90,'A-'],[87,'B+'],[83,'B'],[80,'B-'],[77,'C+'],[73,'C'],[70,'C-'],[67,'D+'],[63,'D'],[60,'D-'],[0,'F']];
        var fi=floors.findIndex(function(r){return r[1]===pm;});
        var lines=['Plus/minus: '+pm+' · Plain scale: '+plain+' · '+(pm===plain?'The two scales agree at this percent.':'The two scales disagree at this percent, so name your scale.')+' '+(s('scale')==='plain'?'Plain-scale GPA points: '+fixedHalfUp(plain==='A'?4:plain==='B'?3:plain==='C'?2:plain==='D'?1:0,1):'Plus/minus GPA points: '+fixedHalfUp(pointsForPercent(p),1))+(p>100?' · Above 100% is extra credit.':'')];
        if(s('scale')==='plain'){var pf=[[90,'A'],[80,'B'],[70,'C'],[60,'D'],[0,'F']];var pi=pf.findIndex(function(r){return r[1]===plain;});
          if(pi>0)lines.push(fmt(pf[pi-1][0]-p,1)+' points to the next plain grade up ('+pf[pi-1][1]+' at '+pf[pi-1][0]+'%).');
          if(plain!=='F')lines.push(fmt(p-pf[pi][0],1)+' points above the plain '+plain+' floor ('+pf[pi][0]+'%).');}
        else{if(fi>0)lines.push(fmt(floors[fi-1][0]-p,1)+' points to the next grade up ('+floors[fi-1][1]+' at '+floors[fi-1][0]+'%).');
        if(pm!=='F')lines.push(fmt(p-floors[fi][0],1)+' points above the '+pm+' floor ('+floors[fi][0]+'%).');}
        resultBox(out,fmt(p,1)+'% = '+head,lines);
      },
      attendance: function () {
        if ((isFinite(v('attended'))&&Math.floor(v('attended'))!==v('attended'))||(isFinite(v('total'))&&Math.floor(v('total'))!==v('total')))
          return resultBox(out, 'Classes attended and total classes must be whole numbers', []);
        var a = attendance(v('attended'), v('total'), v('target'));
        if (!a) return resultBox(out, 'Enter classes attended and total classes', []);
        var lines = [];
        if (a.need != null) lines.push(a.need === 0 ? 'You are already at your target.' :
          'Attend the next <strong>' + a.need + '</strong> classes in a row to reach ' + fmt(v('target'), 0) + '%.');
        if (a.canMiss != null) lines.push('You can miss <strong>' + a.canMiss + '</strong> more classes and stay at or above ' + fmt(v('target'), 0) + '%.');
        if (v('target') === 100 && a.percent < 100) lines.push('A 100% target is no longer reachable after a missed class; attend every remaining class to get as close as possible.');
        resultBox(out, fmt(a.percent, 1) + '% attendance', lines);
      }
    };
    /* Central per-engine ranges: [field id, label, min, max, minExclusive].
       max is null where bonus/extra credit may pass the usual ceiling
       (points earned, current/score percentages, letter-lookup percents);
       weights, targets, GPA and test-score scales are capped. Blank
       optional fields are ignored; filled out-of-range values stop the
       calculation with a clear message instead of a nonsense result. */
    var FIELD_RULES = {
      needed: [['current','Current grade',0,null],['desired','Target grade',0,100],['weight', /exam/i.test(document.title) && !/final|midterm/i.test(document.title) ? 'Exam weight' : /midterm/i.test(document.title) ? 'Midterm weight' : 'Assessment weight (midterm or final)',0,100,true],
        ['expected','Expected final score',0,null],['passGrade','Passing grade',0,100],['mustPass','Must-pass final score',0,100],
        ['adv-testsWeight','Tests category weight',0,100,true],['adv-testsTaken','Tests taken',0,null],
        ['adv-countsAs','Final counts as (tests)',0,null,true],['adv-testsAverage','Tests average',0,null],
        ['adv-lowest','Lowest test score',0,null],['adv-testCount','Number of tests',0,null,true],
        ['adv-pointsEarned','Points earned so far',0,null],['adv-finalPoints','Final points',0,null,true],
        ['adv-totalPoints','Total course points',0,null,true]],
      whatif: [['current','Current grade',0,null],['remaining','Remaining work weight',0,100,true],
        ['expected','Expected average on remaining work',0,null],['desired','Desired final grade',0,100]],
      easyGrader: [['total','Total questions',0,1000,true],['count','Number wrong or correct',0,null],
        ['customA','Custom A cut-off',0,100],['customB','Custom B cut-off',0,100],
        ['customC','Custom C cut-off',0,100],['customD','Custom D cut-off',0,100]],
      quiz: [['correct','Correct answers',0,null],['total','Total questions',0,null,true]],
      testScore: [['earned','Points earned',0,null],['possible','Points possible',0,null,true]],
      assignment: [['earned','Points earned',0,null],['possible','Points possible',0,null,true],['weight','Assignment weight',0,100]],
      curve: [['score','Your score',0,null],['highest','Highest score in class',0,null,true],
        ['average','Class average',0,null],['target','Target average',0,100]],
      letter: [['percent','Percentage grade',0,null]],
      gpaPercent: [['gpa','GPA',0,null]],
      ibTotal: [['s1','Subject 1 grade',1,7],['s2','Subject 2 grade',1,7],['s3','Subject 3 grade',1,7],
        ['s4','Subject 4 grade',1,7],['s5','Subject 5 grade',1,7],['s6','Subject 6 grade',1,7],['bonus','TOK / EE bonus points',0,3]],
      gradingScale: [['total','Total points or questions',0,null,true],['passing','Passing grade',0,100]],
      gradeScale: [['percent','Percentage',0,null]],
      apScore: [['mcq','Multiple-choice correct',0,null],['mcqTotal','Multiple-choice total',0,null,true],
        ['frq','Free-response points earned',0,null],['frqTotal','Free-response points possible',0,null,true],
        ['mcqWeight','Multiple-choice weight',0,100]],
      ageGrade: [['age','Age',0,120]],
      pctOff: [['price','Original price',0,null],['percent','Discount',0,100],['tax','Sales tax',0,100]],
      zScore: [['sd','Standard deviation',0,null,true]],
      actScore: [['english','English score',1,36],['math','Math score',1,36],['reading','Reading score',1,36],['science','Science score',0,36]],
      winPct: [['wins','Wins',0,null],['losses','Losses',0,null],['ties','Ties',0,null]],
      finalExam: [['current','Current grade',0,null],['weight','Final exam weight',0,100,true],
        ['desired','Desired course grade',0,100],['examMax','Highest possible final score',0,null,true]],
      letterScale: [['percent','Percentage',0,null]],
      gradeWeight: [['current','Current grade',0,null],['score','Assignment score',0,null],['weight','Assignment weight',0,100],
        ['target','Target grade',0,100],['categoryWeight','Category weight',0,100],['itemCount','Equal items in the category',0,null,true]],
      finalExamGrade: [['earned','Points earned on the final',0,null],['possible','Points possible on the final',0,null,true],
        ['curvePoints','Curve or extra points',0,null],
        ['current','Current course grade',0,null],['weight','Final exam weight',0,100],['target','Course grade target',0,100]],
      gpaLetter: [['gpa','GPA',0,null]],
      teacherGrade: [['homeworkScore','Homework average',0,null],['homeworkWeight','Homework weight',0,100],
        ['quizzesScore','Quizzes average',0,null],['quizzesWeight','Quizzes weight',0,100],
        ['testsScore','Tests average',0,null],['testsWeight','Tests weight',0,100],
        ['remainingWeight','Remaining weight',0,100],['target','Target for remaining work',0,100],
        ['totalQuestions','Total questions',0,null,true],['wrong','Number wrong',0,null]],
      gradebook: [['homeworkEarned','Homework points earned',0,null],['homeworkPossible','Homework points possible',0,null,true],['homeworkWeight','Homework weight',0,100],
        ['quizzesEarned','Quizzes points earned',0,null],['quizzesPossible','Quizzes points possible',0,null,true],['quizzesWeight','Quizzes weight',0,100],
        ['testsEarned','Tests points earned',0,null],['testsPossible','Tests points possible',0,null,true],['testsWeight','Tests weight',0,100]],
      gradeConversion: [['value','Value',0,null],['sourceMax','Source scale maximum',0,null,true],['targetMax','Target scale maximum',0,null,true]],
      cgpaPercent: [['cgpa','CGPA',0,10],['customMultiplier','Custom multiplier',0,null,true],['reversePercent','Percentage to convert back',0,100]],
      apCalc: [['mcqCorrect','Multiple-choice correct',0,null],['frq1','Free-response Q1',0,9],['frq2','Free-response Q2',0,9],
        ['frq3','Free-response Q3',0,9],['frq4','Free-response Q4',0,9],['frq5','Free-response Q5',0,9],['frq6','Free-response Q6',0,9]],
      bowling: [['totalPins','Total pins',0,null],['games','Games bowled',0,null,true],
        ['basis','Handicap basis score',0,null,true],['handicapPercent','Handicap percentage',0,100]],
      averagePercentage: [['percent1','Percentage 1',0,null],['weight1','Weight 1',0,null],
        ['percent2','Percentage 2',0,null],['weight2','Weight 2',0,null],
        ['percent3','Percentage 3',0,null],['weight3','Weight 3',0,null]],
      psatScore: [['rwCorrect','Reading and Writing correct',0,54],['mathCorrect','Math correct',0,44],
        ['rwScore','Reading and Writing score',160,760],['mathScore','Math score',160,760]],
      gradeChart: [['percent','Percentage',0,null]],
      marksCalc: [['s1Obtained','English Literature marks obtained',0,null],['s1Total','English Literature total marks',0,null],
        ['s2Obtained','Mathematics marks obtained',0,null],['s2Total','Mathematics total marks',0,null],
        ['s3Obtained','Physics marks obtained',0,null],['s3Total','Physics total marks',0,null],
        ['s4Obtained','Art marks obtained',0,null],['s4Total','Art total marks',0,null],
        ['targetPercent','Target overall percentage',0,100],['remainingTotal','Total marks still to come',0,null]],
      gapCalc: [['paceMinutes','Pace minutes',0,null],['paceSeconds','Pace seconds',0,59],['gradient','Gradient',-45,45]],
      percentGpa: [['percent','Percentage',0,null]],
      percentGrade: [['percent','Percentage',0,null]],
      attendance: [['attended','Classes attended',0,null],['total','Total classes',0,null,true],['target','Target attendance',0,100]]
    };
    function validationError() {
      var rules = (FIELD_RULES[cfg.engine] || []).slice();
      var skip = {};
      if (cfg.engine === 'curve') {
        if (s('method') === 'sqrt') skip = { highest: 1, average: 1, target: 1 };
        else if (s('method') === 'linear') skip = { average: 1, target: 1 };
        else skip = { highest: 1 };
      } else if (cfg.engine === 'easyGrader' && s('scale') !== 'custom') {
        skip = { customA: 1, customB: 1, customC: 1, customD: 1 };
      } else if (cfg.engine === 'gradeWeight') {
        skip = s('mode') === 'effectiveWeight'
          ? { current: 1, score: 1, weight: 1, target: 1 }
          : { categoryWeight: 1, itemCount: 1 };
        if (s('mode') === 'impact') skip.target = 1;
      } else if (cfg.engine === 'teacherGrade') {
        skip = s('mode') === 'stack'
          ? { homeworkScore: 1, homeworkWeight: 1, quizzesScore: 1, quizzesWeight: 1, testsScore: 1, testsWeight: 1, remainingWeight: 1, target: 1 }
          : { totalQuestions: 1, wrong: 1 };
      } else if (cfg.engine === 'gradeConversion') {
        if (s('mode') === 'percent') skip = { sourceMax: 1, targetMax: 1 };
        else if (s('mode') !== 'scale') skip = { value: 1, sourceMax: 1, targetMax: 1 };
      } else if (cfg.engine === 'cgpaPercent' && s('rule') !== 'custom') {
        skip = { customMultiplier: 1 };
      } else if (cfg.engine === 'psatScore') {
        skip = s('mode') === 'exact' ? { rwCorrect: 1, mathCorrect: 1 } : { rwScore: 1, mathScore: 1 };
      }
      var checks = rules.filter(function (r) { return !skip[r[0]]; }).map(function (r) {
        var excl = r[4];
        if (cfg.engine === 'gradeWeight' && r[0] === 'weight' && s('mode') === 'neededScore') excl = true;
        return [elFor(r[0]), v(r[0]), fieldLabel(r[0], r[1]), r[2], r[3], excl];
      });
      var msg = firstRangeError(checks);
      if (msg) return msg;
      /* Cross-field ranges a single-field rule cannot express. */
      ['correct','count','customA','mcq','frq','attended','wrong','adv-finalPoints','gpa','science','s1',
       'mcqCorrect','curvePoints','classFinals','paceMinutes','start'].forEach(function (id) {
        var el = elFor(id); if (el) el.removeAttribute('aria-invalid');
      });
      var cross = [];
      function crossCheck(bad, text, id) { if (bad) cross.push([text, id]); }
      if (cfg.engine === 'quiz') crossCheck(isFinite(v('total')) && v('total') % 1 !== 0, 'Total questions must be a whole number.', 'total');
      if (cfg.engine === 'easyGrader') {
        crossCheck(v('count') > v('total'), 'The count cannot be more than the total questions.', 'count');
        if (s('scale') === 'custom' && [v('customA'), v('customB'), v('customC'), v('customD')].every(isFinite) &&
            !(v('customA') > v('customB') && v('customB') > v('customC') && v('customC') > v('customD')))
          crossCheck(true, 'Custom cut-offs must go down from A to D (for example 90, 80, 70, 60).', 'customA');
      }
      if (cfg.engine === 'apScore') {
        crossCheck(v('mcq') > v('mcqTotal'), 'Multiple-choice correct cannot be more than the multiple-choice total.', 'mcq');
        crossCheck(v('frq') > v('frqTotal'), 'Free-response points earned cannot be more than points possible.', 'frq');
      }
      if (cfg.engine === 'attendance') crossCheck(v('attended') > v('total'), 'Classes attended cannot be more than total classes held.', 'attended');
      if (cfg.engine === 'teacherGrade' && s('mode') === 'stack')
        crossCheck(v('wrong') > v('totalQuestions'), 'Number wrong cannot be more than total questions.', 'wrong');
      if (cfg.engine === 'needed')
        crossCheck(isFinite(v('adv-finalPoints')) && isFinite(v('adv-totalPoints')) && v('adv-finalPoints') > v('adv-totalPoints'),
          'Final points cannot be more than total course points.', 'adv-finalPoints');
      if (cfg.engine === 'gpaPercent')
        crossCheck(isFinite(v('gpa')) && v('gpa') > num(s('scale')), 'GPA must be at most ' + fmt(num(s('scale')), 1) + ' on that scale.', 'gpa');
      if (cfg.engine === 'actScore')
        crossCheck(isFinite(v('science')) && v('science') > 0 && v('science') < 1, 'Science score must be 0 if not taken, or from 1 to 36.', 'science');
      if (cfg.engine === 'ibTotal')
        crossCheck(['s1','s2','s3','s4','s5','s6','bonus'].some(function (id) { return isFinite(v(id)) && v(id) % 1 !== 0; }),
          'IB subject grades and bonus points must be whole numbers.', 's1');
      if (cfg.engine === 'apCalc') {
        var mcqMax = (s('format') === 'earlier-45' || s('format') === '45') ? 45 : 42;
        crossCheck(v('mcqCorrect') > mcqMax, 'Multiple-choice correct must be at most ' + mcqMax + ' for that exam format.', 'mcqCorrect');
      }
      if (cfg.engine === 'finalExamGrade')
        crossCheck(isFinite(v('earned')) && v('earned') + (isFinite(v('curvePoints')) ? v('curvePoints') : 0) < 0,
          'Points earned plus curve points cannot be below 0.', 'curvePoints');
      if (cfg.engine === 'gradebook') {
        var finals = (s('classFinals') || '').split(',').map(function (x) { return num(x); }).filter(isFinite);
        crossCheck(finals.some(function (x) { return x < 0; }), 'Class final grades cannot be below 0.', 'classFinals');
      }
      if (cfg.engine === 'gapCalc')
        crossCheck(isFinite(v('paceMinutes')) && isFinite(v('paceSeconds')) && v('paceMinutes') * 60 + v('paceSeconds') <= 0,
          'Pace must be above 0.', 'paceMinutes');
      if (cfg.engine === 'winPct') crossCheck(['wins','losses','ties'].some(function(id){return isFinite(v(id))&&v(id)%1!==0;}), 'Wins, losses and ties must be whole numbers.', 'wins');
      if (cfg.engine === 'pctDecrease')
        crossCheck(v('start') === 0, 'Starting value cannot be 0 for a percentage decrease.', 'start');
      if (cross.length) {
        var el = elFor(cross[0][1]); if (el) el.setAttribute('aria-invalid', 'true');
        return cross[0][0];
      }
      return null;
    }
    (FIELD_RULES[cfg.engine] || []).forEach(function (r) {
      var el = elFor(r[0]); if (!el) return;
      el.setAttribute('min', r[2]); if (r[3] != null) el.setAttribute('max', r[3]);
    });
    var runEngine = engines[cfg.engine] || function(){ resultBox(out,'Enter your numbers',[]); };
    function run() {
      var msg = validationError();
      if (msg) return showInvalid(out, msg, extra);
      return runEngine();
    }
    $$('input,select', root).forEach(function (i) { i.addEventListener('input', run); });
    if (cfg.engine === 'gradeConversion') {
      var modeSel = $('#f-mode', root);
      if (modeSel) modeSel.addEventListener('change', function () {
        var valEl = $('#f-value', root);
        if (!valEl) return;
        if (modeSel.value === 'scale') { valEl.value = 8.5; var sm=$('#f-sourceMax',root), tm=$('#f-targetMax',root); if(sm)sm.value=10; if(tm)tm.value=4; }
        else if (modeSel.value === 'percent') { valEl.value = 84; }
        run();
      });
    }
    var resetBtn = $('.reset-fields', root);
    if (resetBtn) resetBtn.addEventListener('click', function(){ $$('input',root).forEach(function(i){i.value='';}); $$('select',root).forEach(function(sel){ var d=sel.querySelector('option[selected]'); sel.value=d?d.value:sel.options[0].value; }); var ex=document.querySelector('.example-pill'); if(ex)ex.remove(); run(); });
    if (cfg.engine === 'needed' && cfg.finalPack) {
      $$('.goal-chip', root).forEach(function (b) { b.addEventListener('click', function () {
        $('#f-desired', root).value = b.getAttribute('data-target'); run(); }); });
      var copyBtn = $('#copyResult', root);
      if (copyBtn) copyBtn.addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(out.innerText);
        copyBtn.textContent = 'Copied'; });
      var plannerRows = $('#plannerRows', root), plannerOut = $('#plannerOut', root);
      function plannerCalc() {
        var checks = [];
        $$('.planner-row', plannerRows).forEach(function (row) {
          checks.push([$('.p-current', row), num($('.p-current', row).value), 'Planner current grade', 0, null]);
          checks.push([$('.p-weight', row), num($('.p-weight', row).value), 'Planner final weight', 0, 100, true]);
          checks.push([$('.p-target', row), num($('.p-target', row).value), 'Planner target grade', 0, 100]);
        });
        var invalidMsg = firstRangeError(checks);
        if (invalidMsg) {
          plannerOut.innerHTML = '<p class="note" role="alert">' + invalidMsg + ' Fix that value and the ranking will update.</p>';
          return;
        }
        var items = $$('.planner-row', plannerRows).map(function (row) {
          var name = $('.p-name', row).value || 'Class';
          var r = finalGradeCalc(num($('.p-current', row).value), num($('.p-target', row).value), num($('.p-weight', row).value), {});
          return r ? { name: name, needed: r.neededRaw, verdict: r.verdict } : null;
        }).filter(Boolean).sort(function (a, b) { return b.needed - a.needed; });
        plannerOut.innerHTML = items.length ? '<ol class="steps">' + items.map(function (it) {
          return '<li><strong>' + it.name.replace(/</g, '&lt;') + '</strong>: needs ' + fmt(Math.max(0, it.needed), 1) + '% (' + it.verdict + ')</li>';
        }).join('') + '</ol><p class="note">Ranked hardest final first. Study where the needed score is close to your usual test score and can still change your letter.</p>' : '';
      }
      function plannerAdd(name, cur, wt, tgt) {
        var row = document.createElement('div');
        row.className = 'field-grid planner-row';
        row.innerHTML = '<label class="field"><span>Class</span><input class="p-name" type="text" aria-label="Class name" value="' + name + '"></label>' +
          '<label class="field"><span>Current %</span><input class="p-current" type="number" inputmode="decimal" step="any" min="0" aria-label="Current grade percent" value="' + cur + '"></label>' +
          '<label class="field"><span>Final weight %</span><input class="p-weight" type="number" inputmode="decimal" step="any" min="0" max="100" aria-label="Final weight percent" value="' + wt + '"></label>' +
          '<label class="field"><span>Target %</span><input class="p-target" type="number" inputmode="decimal" step="any" min="0" max="100" aria-label="Target grade percent" value="' + tgt + '"></label>';
        plannerRows.appendChild(row);
        $$('input', row).forEach(function (i) { i.addEventListener('input', plannerCalc); });
        plannerCalc();
      }
      plannerAdd('Math', 88, 25, 90); plannerAdd('History', 92, 20, 90);
      $('#plannerAdd', root).addEventListener('click', function () { plannerAdd('', '', '', 90); });
    }
    if (cfg.engine === 'easyGrader') {
      var stack = [];
      var stackOut = $('#stackOut', root);
      function stackRender() {
        var st = stackStats(stack.map(function (x) { return x.pct; }));
        if (!st) { stackOut.innerHTML = '<p class="note">No papers saved yet.</p>'; return; }
        var d = st.distribution;
        stackOut.innerHTML = '<p><strong>' + st.count + ' papers</strong> · class average ' + fmt(st.average, 1) +
          '% · highest ' + fmt(st.high, 1) + '% · lowest ' + fmt(st.low, 1) + '%</p>' +
          '<p>Letter counts (plain scale): A ' + d.A + ' · B ' + d.B + ' · C ' + d.C + ' · D ' + d.D + ' · F ' + d.F + '</p>' +
          '<ol class="steps">' + stack.map(function (x) {
            return '<li>' + fmt(x.wrong, 1) + ' wrong, ' + fmt(x.pct, 1) + '% (' + x.letter + ')</li>';
          }).join('') + '</ol>';
      }
      function stackSave() {
        var custom = { A: v('customA'), B: v('customB'), C: v('customC'), D: v('customD') };
        var r = easyGraderCalc(v('total'), v('count'), s('mode'), s('scale'), custom, s('roundUp') === 'round');
        if (!r) return;
        stack.push({ wrong: r.wrong, correct: r.correct, total: r.total, pct: r.pct, letter: r.letter });
        $('#f-count', root).value = 0; run(); stackRender();
      }
      $$('.preset-total', root).forEach(function (b) { b.addEventListener('click', function () {
        $('#f-total', root).value = b.getAttribute('data-total'); run(); }); });
      $('#stackSave', root).addEventListener('click', stackSave);
      $('#stackClear', root).addEventListener('click', function () { stack = []; stackRender(); });
      $('#stackCopy', root).addEventListener('click', function () {
        var csv = 'wrong,correct,total,percent,letter\n' + stack.map(function (x) {
          return [x.wrong, x.correct, x.total, fixedHalfUp(x.pct, 1), x.letter].join(',');
        }).join('\n');
        if (navigator.clipboard) navigator.clipboard.writeText(csv);
        this.textContent = 'CSV copied';
      });
      document.addEventListener('keydown', function (e) {
        var t = e.target.tagName;
        if (e.ctrlKey || e.metaKey || e.altKey || t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
        var countEl = $('#f-count', root), cur = num(countEl.value) || 0;
        var dir = s('mode') === 'correct' ? -1 : 1;
        if (e.key === 'w' || e.key === 'W') { countEl.value = Math.max(0, cur + dir); run(); }
        else if (e.key === 'e' || e.key === 'E') { countEl.value = Math.max(0, cur + dir * 0.5); run(); }
        else if (e.key === 'r' || e.key === 'R') stackSave();
      });
      stackRender();
    }
    run();
  }

  document.addEventListener('DOMContentLoaded', function () {
    $$('[data-calc]').forEach(function (root) {
      var cfg = {};
      try { cfg = JSON.parse(root.getAttribute('data-config') || '{}'); } catch (e) { cfg = {}; }
      if (root.getAttribute('data-calc') === 'rows') rowCalc(root, cfg);
      else fieldCalc(root, cfg);
    });
    var year = $('#year'); if (year) year.textContent = new Date().getFullYear();
  });
}

/* Homepage report card live sync (hero) */
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    var pie = document.getElementById('rcPie');
    if (!pie) return;
    var colors = ['#6d28d9', '#1e9be0', '#ec4899', '#a78bfa', '#f59e0b', '#10b981', '#f43f5e', '#64748b'];
    function sync() {
      var rows = [];
      document.querySelectorAll('.hero-calc .calc-table tbody tr').forEach(function (tr) {
        var name = tr.querySelector('.r-name'), a = tr.querySelector('.r-a'), b = tr.querySelector('.r-b');
        if (a && b) rows.push({ name: name ? name.value : '', grade: gradeValue(a.value), weight: num(b.value) });
      });
      var r = weightedAverage(rows);
      var totalW = rows.reduce(function (s, x) { return s + (isFinite(x.weight) && x.weight > 0 ? x.weight : 0); }, 0);
      if (r) {
        document.getElementById('rcFinal').textContent = fmt(r.average, 1) + '%';
        document.getElementById('rcChip').textContent = letterFor(r.average);
      }
      if (totalW > 0) {
        var acc = 0, parts = [];
        rows.forEach(function (x, i) {
          if (!(isFinite(x.weight) && x.weight > 0)) return;
          var share = x.weight / totalW * 100;
          parts.push(colors[i % colors.length] + ' ' + acc.toFixed(1) + '% ' + (acc + share).toFixed(1) + '%');
          acc += share;
        });
        pie.style.background = 'conic-gradient(' + parts.join(',') + ')';
        var labels = pie.querySelectorAll('.pie-label');
        var valid = rows.filter(function (x) { return isFinite(x.weight) && x.weight > 0; });
        labels.forEach(function (lab, i) {
          if (valid[i]) { lab.style.display = ''; lab.textContent = fmt(valid[i].weight / totalW * 100, 0) + '%'; }
          else lab.style.display = 'none';
        });
        var legend = document.getElementById('rcLegend');
        legend.innerHTML = valid.map(function (x, i) {
          var n = (x.name || 'Category').replace(/</g, '&lt;');
          return '<li><i style="background:' + colors[rows.indexOf(x) % colors.length] + '"></i>' + n + ' <b>' + fmt(x.weight, 0) + '%</b></li>';
        }).join('');
      }
    }
    document.addEventListener('input', sync);
    document.addEventListener('click', function () { setTimeout(sync, 30); });
    setTimeout(sync, 60);
  });
}

/* Homepage illustrated carousel: buttons, dots, gentle auto-advance.
   Pauses on hover/focus and for prefers-reduced-motion. */
(function () {
  if (typeof document === 'undefined') return;
  var root = document.getElementById('homeCarousel');
  if (!root) return;
  var track = root.querySelector('.carousel-track');
  var slides = root.querySelectorAll('.carousel-slide');
  var dots = root.querySelectorAll('.carousel-dot');
  var copySlides = document.querySelectorAll('.carousel-copy-slide');
  var index = 0, timer = null;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(i) {
    index = (i + slides.length) % slides.length;
    track.style.transform = 'translateX(-' + (index * 100) + '%)';
    slides.forEach(function (s, j) {
      if (j === index) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
    });
    copySlides.forEach(function (c, j) { c.hidden = j !== index; });
    dots.forEach(function (d, j) {
      d.classList.toggle('active', j === index);
      if (j === index) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() {
    stop();
    if (reduced || slides.length < 2) return;
    timer = setInterval(function () { show(index + 1); }, 6000);
  }
  root.querySelector('.carousel-btn.prev').addEventListener('click', function () { show(index - 1); start(); });
  root.querySelector('.carousel-btn.next').addEventListener('click', function () { show(index + 1); start(); });
  dots.forEach(function (d, j) { d.addEventListener('click', function () { show(j); start(); }); });
  root.addEventListener('mouseenter', stop);
  root.addEventListener('mouseleave', start);
  root.addEventListener('focusin', stop);
  root.addEventListener('focusout', start);
  show(0); start();
})();

/* Sticky Table of Contents: the full TOC shows once in its normal
   place. Once the visitor scrolls past it, only a slim
   "Table of Contents" bar stays at the top; clicking it pops the
   same links up in a panel. Closes on link click, outside click,
   or Esc. */
(function () {
  if (typeof document === 'undefined') return;
  var toc = document.querySelector('.toc');
  if (!toc) return;
  var list = toc.querySelector('ol, ul');
  if (!list) return;

  var bar = document.createElement('div');
  bar.className = 'toc-bar';
  bar.hidden = true;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toc-bar-btn';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'tocPopup');
  btn.setAttribute('aria-label', 'Table of Contents');
  btn.innerHTML = '<span class="toc-word">TABLE</span>' +
    '<span class="toc-word">OF</span>' +
    '<span class="toc-word">CONTENTS</span>' +
    '<span class="toc-chev" aria-hidden="true">&#8250;</span>';
  bar.appendChild(btn);

  var popup = document.createElement('nav');
  popup.className = 'toc-popup';
  popup.id = 'tocPopup';
  popup.hidden = true;
  popup.setAttribute('aria-label', 'Table of contents');
  var heading = document.createElement('strong');
  heading.textContent = 'Table of Contents';
  popup.appendChild(heading);
  popup.appendChild(list.cloneNode(true));

  document.body.appendChild(bar);
  document.body.appendChild(popup);

  function close(refocus) {
    if (popup.hidden) return;
    popup.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  }
  function open() {
    popup.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    var first = popup.querySelector('a');
    if (first) first.focus();
  }
  btn.addEventListener('click', function () {
    if (popup.hidden) open(); else close(false);
  });
  popup.addEventListener('click', function (e) {
    if (e.target.closest('a')) close(false);
  });
  document.addEventListener('click', function (e) {
    if (!popup.hidden && !popup.contains(e.target) && !bar.contains(e.target)) close(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close(true);
  });

  var hero = document.querySelector('.home-hero, .page-hero');
  function update() {
    // Tab appears once the hero ends (nabil could not see it before),
    // or once the full TOC itself has scrolled past.
    var past = toc.getBoundingClientRect().bottom < 0 ||
      (hero && hero.getBoundingClientRect().bottom < 70);
    bar.hidden = !past;
    if (!past) close(false);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(update, { threshold: 0 }).observe(toc);
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { update(); ticking = false; });
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
})();

/* Side-panel live result mirror: copies the calculator result into
   the sticky side panel so it stays visible beside the calculator. */
(function () {
  if (typeof document === 'undefined') return;
  var side = document.querySelector('[data-side-result]');
  if (!side) return;
  var detail = document.querySelector('[data-side-detail]');
  function sync() {
    var main = document.querySelector('.calc-card .result-main');
    if (!main) return;
    var text = main.textContent.replace(/\s+/g, ' ').trim();
    if (text) side.textContent = text;
    var line = document.querySelector('.calc-card .result-lines div');
    if (detail && line) {
      var d = line.textContent.replace(/\s+/g, ' ').trim();
      if (d) detail.textContent = d;
    }
  }
  var card = document.querySelector('.calc-card');
  if (card && 'MutationObserver' in window) {
    new MutationObserver(sync).observe(card, { childList: true, subtree: true, characterData: true });
  }
  sync();
  setTimeout(sync, 300);
})();

/* 3D hero tilt: report card / tool visual follows the mouse gently.
   Desktop fine-pointer only; off for reduced motion; mobile floats. */
(function () {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.matchMedia('(pointer: fine)').matches) return;
  var targets = document.querySelectorAll('.home-hero .report-card, .hero-visual-card');
  targets.forEach(function (card) {
    var zone = card.closest('.hero-visual-col, .page-hero-visual') || card;
    var raf = null;
    zone.addEventListener('pointermove', function (e) {
      var r = zone.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        card.classList.add('tilting');
        card.style.setProperty('--ry', (x * 14).toFixed(2) + 'deg');
        card.style.setProperty('--rx', (-y * 11).toFixed(2) + 'deg');
      });
    });
    zone.addEventListener('pointerleave', function () {
      card.classList.remove('tilting');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    });
  });
})();
