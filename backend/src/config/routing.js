// Deterministic routing policy. Departments can override keywords in MongoDB.
const numberSetting = (name, fallback, min, max) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
};

const policy = {
  titleWeight: 1.5,
  descriptionWeight: 1,
  categoryWeight: 2,
  fuzzyWeight: 0.7,
  minimumTextScore: 4,
  confidenceThreshold: numberSetting("ROUTING_CONFIDENCE_THRESHOLD", 0.65, 0, 1),
  minimumMargin: numberSetting("ROUTING_MINIMUM_MARGIN", 0.2, 0, 1),
};

const keywords = (entries) => entries.map(([term, weight]) => ({ term, weight }));
const departments = {
  PWD: { name: "Public Works Department (PWD)", categories: ["roads"], keywords: keywords([
    ["pothole", 5], ["broken road", 5], ["road damage", 5], ["footpath", 4],
    ["pavement", 4], ["bridge", 4], ["asphalt", 4], ["road", 1], ["sidewalk", 4],
    ["road broken", 5], ["damaged road", 5], ["road repair", 5], ["road condition", 4],
  ]) },
  DJB: { name: "Jal Sansthan (Water & Sewage)", categories: ["water"], keywords: keywords([
    ["pipeline", 5], ["water main", 5], ["water supply", 5], ["water pressure", 4],
    ["drinking water", 4], ["sewer", 5], ["sewage", 5], ["drain", 4],
    ["waterlogging", 4], ["water", 1], ["leak", 2], ["pipe", 4],
    ["no water", 5], ["water shortage", 5], ["dirty water", 5], ["water not coming", 5], ["blocked drain", 5],
  ]) },
  LMC: { name: "Nagar Nigam (Sanitation & Waste)", categories: ["sanitation"], keywords: keywords([
    ["garbage", 5], ["rubbish", 5], ["trash", 5], ["waste", 4], ["litter", 4],
    ["overflowing bin", 5], ["dump", 4], ["sanitation", 4], ["refuse collection", 5],
  ]) },
  MVVNL: { name: "Madhyanchal Vidyut Vitran (MVVNL)", categories: ["electricity"], keywords: keywords([
    ["streetlight", 5], ["street light", 5], ["power cut", 5], ["blackout", 5],
    ["transformer", 5], ["voltage", 4], ["electricity", 4], ["electric wire", 5],
    ["power outage", 5], ["lamp post", 4], ["exposed wire", 5],
    ["light not working", 5], ["power failure", 5], ["power supply", 4],
  ]) },
  EDU: { name: "Basic Education Department", categories: ["education"], keywords: keywords([
    ["school building", 5], ["classroom", 5], ["midday meal", 5], ["mid day meal", 5],
    ["teacher", 4], ["school", 1], ["education", 4], ["school toilet", 5],
  ]) },
  CIVIC: { name: "Urban Civic Redressal Cell", categories: ["other"], keywords: keywords([
    ["encroachment", 5], ["public nuisance", 5], ["illegal construction", 5],
    ["noise pollution", 5], ["stray animal", 4],
  ]) },
};

module.exports = { policy, departments };
