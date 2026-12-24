/**
 * Every piece of information Clementine can type into a form is a fact with a key from this table.
 * Aliases are how portals label the same thing. `scoped` aliases only count when the field sits in
 * a section about that subject: "Phone" under "Employer" is not the applicant's phone.
 */
import { INTL } from './aliases-intl.ts'

export type FactType = 'text' | 'date' | 'country' | 'enum' | 'bool' | 'phone' | 'email' | 'number' | 'money'

export type Subject =
  | 'applicant' | 'birth' | 'passport' | 'work' | 'stay' | 'trip' | 'funding' | 'insurance' | 'history' | 'family'
  | 'other-person'

export interface FactDef {
  key: string
  label: string
  type: FactType
  group: 'Identity' | 'Passport' | 'Contact' | 'Work' | 'Trip' | 'Stay' | 'Money' | 'Insurance' | 'History' | 'Family'
  question: string
  aliases: string[]
  scoped?: { subject: Subject; aliases: string[] }[]
  values?: Record<string, string[]>
  /** Must come from the applicant's own answer. Never inferred, never read from a document. */
  askOnly?: boolean
}

export const FACTS: FactDef[] = [
  { key: 'applicant.self', label: 'Applying for yourself', type: 'bool', group: 'Identity', askOnly: true,
    question: 'Are you applying for yourself?',
    aliases: ['are you applying for yourself', 'applying for myself', 'i am the applicant', 'stellen sie den antrag für sich selbst', 'demandez vous un visa pour vous même', 'are you completing this form for yourself'] },
  { key: 'identity.surname', label: 'Surname', type: 'text', group: 'Identity', question: 'What is your surname, as printed in your passport?',
    aliases: ['surname', 'surnames', 'family name', 'last name', 'surname family name', 'primary identifier', 'familienname', 'nachname', 'nom', 'nom de famille', 'nom nom de famille', 'surname as in passport'] },
  { key: 'identity.givenNames', label: 'Given names', type: 'text', group: 'Identity', question: 'What are your given names, as printed in your passport?',
    aliases: ['given names', 'given name', 'first name', 'first names', 'first and middle names', 'forename', 'forenames', 'first name given name', 'secondary identifier', 'vorname', 'vornamen', 'prenom', 'prenoms'] },
  { key: 'identity.fullName', label: 'Full name', type: 'text', group: 'Identity', question: 'What is your full name?',
    aliases: ['full name', 'applicant name', 'name of applicant', 'full name of applicant', 'name as in passport', 'name of insured', 'insured person', 'insured', 'guest name', 'lead guest', 'passenger', 'passenger name', 'account holder', 'employee name', 'nom complet'] },
  { key: 'identity.surnameAtBirth', label: 'Surname at birth', type: 'text', group: 'Identity', question: 'What was your surname at birth?',
    aliases: ['surname at birth', 'birth name', 'maiden name', 'former family names', 'former surname', 'previous surname', 'surname at birth former family names', 'other surnames used', 'nachname bei der geburt', 'geburtsname', 'nom de naissance', 'nom de naissance nom de famille anterieur', 'nom a la naissance', 'nom de jeune fille'] },
  { key: 'identity.dateOfBirth', label: 'Date of birth', type: 'date', group: 'Identity', question: 'What is your date of birth?',
    aliases: ['date of birth', 'birth date', 'birthdate', 'dob', 'born on', 'day of birth', 'geburtsdatum', 'geboren am', 'date de naissance'] },
  { key: 'identity.placeOfBirth', label: 'Place of birth', type: 'text', group: 'Identity', question: 'Which town or city were you born in?',
    aliases: ['place of birth', 'city of birth', 'town of birth', 'birth place', 'birthplace', 'city town of birth', 'geburtsort', 'lieu de naissance', 'ville de naissance'], scoped: [{ subject: 'birth', aliases: ['city', 'town', 'town city', 'city town', 'place'] }] },
  { key: 'identity.countryOfBirth', label: 'Country of birth', type: 'country', group: 'Identity', question: 'Which country were you born in?',
    aliases: ['country of birth', 'birth country', 'country region of birth', 'geburtsland', 'pays de naissance'], scoped: [{ subject: 'birth', aliases: ['country', 'country region'] }] },
  { key: 'identity.sex', label: 'Sex', type: 'enum', group: 'Identity', question: 'What sex is printed in your passport?',
    aliases: ['sex', 'gender', 'geschlecht', 'sexe', 'genre'],
    values: { male: ['male', 'm', 'man', 'mannlich', 'homme', 'masculin'], female: ['female', 'f', 'woman', 'weiblich', 'femme', 'feminin'], other: ['other', 'x', 'divers', 'unspecified', 'autre'] } },
  { key: 'identity.maritalStatus', label: 'Civil status', type: 'enum', group: 'Identity', question: 'What is your civil status?',
    aliases: ['marital status', 'civil status', 'partnership status', 'relationship status', 'familienstand', 'etat civil', 'situation familiale'],
    values: { single: ['single', 'never married', 'unmarried', 'ledig', 'celibataire'], married: ['married', 'verheiratet', 'marie', 'mariee'], partnership: ['registered partnership', 'civil partnership', 'civil union domestic partnership', 'eingetragene partnerschaft', 'pacs', 'partenariat enregistre'], separated: ['separated', 'legally separated', 'getrennt lebend', 'separe', 'separee'], divorced: ['divorced', 'geschieden', 'divorce', 'divorcee'], widowed: ['widowed', 'widow er', 'widow', 'widower', 'verwitwet', 'veuf', 'veuve', 'veuf veuve'] } },
  { key: 'identity.nationality', label: 'Nationality', type: 'country', group: 'Identity', question: 'What is your current nationality?',
    aliases: ['nationality', 'current nationality', 'citizenship', 'country of citizenship', 'country region of origin nationality', 'country of nationality', 'derzeitige staatsangehorigkeit', 'staatsangehorigkeit', 'nationalite', 'nationalite actuelle'] },
  { key: 'identity.nationalityAtBirth', label: 'Nationality at birth', type: 'country', group: 'Identity', question: 'What was your nationality at birth?',
    aliases: ['nationality at birth', 'nationality at birth if different', 'original nationality', 'staatsangehorigkeit bei der geburt', 'nationalite a la naissance'] },
  { key: 'identity.nationalId', label: 'National ID number', type: 'text', group: 'Identity', question: 'What is your national identity number?',
    aliases: ['national identity number', 'national identification number', 'national id', 'national id number', 'national identity number where applicable', 'identity card number', 'personal number', 'nationale identitatsnummer', 'numero national d identite', 'numero d identite nationale', 'id number issued to you by your government'] },

  { key: 'passport.type', label: 'Travel document type', type: 'enum', group: 'Passport', question: 'What type of passport do you hold?',
    aliases: ['type of travel document', 'travel document type', 'passport type', 'passport travel document type', 'document type', 'type of passport', 'art des reisedokuments', 'type de document de voyage'],
    values: { ordinary: ['ordinary passport', 'regular', 'normal passport', 'standard passport', 'ordinary', 'passport', 'reisepass', 'passeport ordinaire'], diplomatic: ['diplomatic passport', 'diplomatic'], service: ['service passport', 'service'], official: ['official passport', 'official'], special: ['special passport', 'special'] } },
  { key: 'passport.number', label: 'Passport number', type: 'text', group: 'Passport', question: 'What is your passport number?',
    aliases: ['passport number', 'passport no', 'travel document number', 'number of travel document', 'passport travel document number', 'document number', 'nummer des reisedokuments', 'passnummer', 'numero de passeport', 'numero du document de voyage'],
    scoped: [{ subject: 'passport', aliases: ['number', 'no', 'document no', 'nummer', 'numero'] }] },
  { key: 'passport.issueDate', label: 'Passport issue date', type: 'date', group: 'Passport', question: 'When was your passport issued?',
    aliases: ['passport issue date', 'passport issuance date', 'passport date of issue'],
    scoped: [{ subject: 'passport', aliases: ['date of issue', 'issue date', 'issuance date', 'issued on', 'date issued', 'valid from', 'ausstellungsdatum', 'date de delivrance'] }] },
  { key: 'passport.expiryDate', label: 'Passport expiry date', type: 'date', group: 'Passport', question: 'When does your passport expire?',
    aliases: ['passport expiry date', 'passport expiration date', 'passport valid until', 'passport date of expiry'],
    scoped: [{ subject: 'passport', aliases: ['valid until', 'date of expiry', 'expiry date', 'expiration date', 'expires on', 'date of expiration', 'gultig bis', 'date d expiration', 'valable jusqu au'] }] },
  { key: 'passport.issuingCountry', label: 'Issuing country', type: 'country', group: 'Passport', question: 'Which country issued your passport?',
    aliases: ['passport issuing country', 'country that issued passport', 'country authority that issued passport travel document', 'passport country of issue', 'issuing state'],
    scoped: [{ subject: 'passport', aliases: ['issuing country', 'country of issue', 'country of passport', 'issued by country', 'issuing state', 'ausstellender staat', 'pays de delivrance'] }] },
  { key: 'passport.issuedBy', label: 'Issuing authority', type: 'text', group: 'Passport', question: 'Which authority issued your passport? It is printed on the data page.',
    aliases: ['passport issuing authority', 'passport issued by'],
    scoped: [{ subject: 'passport', aliases: ['issued by', 'issuing authority', 'authority', 'place of issue', 'issuing office', 'ausgestellt durch', 'ausgestellt von', 'delivre par', 'autorite'] }] },

  { key: 'contact.addressLine', label: 'Home address', type: 'text', group: 'Contact', question: 'What is your home address (building, street, area)?',
    aliases: ['home address', 'home country address', 'residential address', 'permanent address', 'address of residence', 'applicant s home address', 'current home address', 'adresse du domicile', 'adresse personnelle', 'wohnanschrift'],
    scoped: [{ subject: 'applicant', aliases: ['address', 'adresse', 'house number street', 'address line 1', 'street address', 'street address line 1'] }] },
  { key: 'contact.street', label: 'Street', type: 'text', group: 'Contact', question: 'What street do you live on?',
    aliases: [], scoped: [{ subject: 'applicant', aliases: ['street', 'street name', 'road', 'strasse', 'rue'] }] },
  { key: 'contact.houseNumber', label: 'House number', type: 'text', group: 'Contact', question: 'What is your building or house number?',
    aliases: [], scoped: [{ subject: 'applicant', aliases: ['house number', 'building number', 'street number', 'number', 'street no', 'hausnummer', 'numero de rue'] }] },
  { key: 'contact.city', label: 'City', type: 'text', group: 'Contact', question: 'Which city do you live in?',
    aliases: ['home city', 'city of residence'], scoped: [{ subject: 'applicant', aliases: ['city', 'town', 'town city', 'city town', 'ort', 'wohnort', 'stadt', 'ville', 'locality'] }] },
  { key: 'contact.state', label: 'Region', type: 'text', group: 'Contact', question: 'Which governorate, state or province do you live in?',
    aliases: [], scoped: [{ subject: 'applicant', aliases: ['state', 'province', 'state province', 'region', 'governorate', 'county', 'bundesland'] }] },
  { key: 'contact.postalCode', label: 'Postal code', type: 'text', group: 'Contact', question: 'What is your postal code?',
    aliases: [], scoped: [{ subject: 'applicant', aliases: ['postal code', 'postcode', 'zip code', 'zip', 'postal zone zip code', 'plz', 'postleitzahl', 'code postal'] }] },
  { key: 'contact.country', label: 'Country of residence', type: 'country', group: 'Contact', question: 'Which country do you live in?',
    aliases: ['country of residence', 'country of residency', 'home country', 'country where you live', 'pays de residence'],
    scoped: [{ subject: 'applicant', aliases: ['country', 'country region', 'land', 'pays'] }] },
  { key: 'contact.abroad', label: 'Living outside your nationality', type: 'bool', group: 'Contact', question: 'Do you live in a country other than your country of nationality?',
    aliases: ['is your residence in a country other than that of your current nationality', 'residence in a country other than the country of current nationality', 'do you live outside your country of nationality', 'residence dans un pays autre que celui de la nationalite actuelle'] },
  { key: 'contact.email', label: 'Email', type: 'email', group: 'Contact', question: 'What email address should the consulate use?',
    aliases: ['applicant s email', 'your email', 'your email address'], scoped: [{ subject: 'applicant', aliases: ['email', 'e mail', 'mail', 'email address', 'confirm email', 'confirm email address', 'adresse electronique', 'courriel'] }] },
  { key: 'contact.phone', label: 'Phone', type: 'phone', group: 'Contact', question: 'What phone number should the consulate use, with country code?',
    aliases: ['primary phone number', 'your phone number'], scoped: [{ subject: 'applicant', aliases: ['phone', 'phone number', 'telephone', 'telephone number', 'mobile', 'mobile number', 'mobile phone', 'telephone mobile number', 'telephone mobile phone number', 'contact number', 'telefon', 'telefon mobilfunknummer', 'mobilnummer', 'numero de telephone'] }] },

  { key: 'work.occupation', label: 'Occupation', type: 'text', group: 'Work', question: 'What is your current occupation?',
    aliases: ['current occupation', 'occupation', 'current profession or occupation', 'activity occupation', 'primary occupation', 'profession', 'job title', 'position', 'employment status', 'derzeitige berufliche tatigkeit', 'beruf', 'profession actuelle', 'activite professionnelle actuelle', 'what is your job title'] },
  { key: 'work.employer', label: 'Employer', type: 'text', group: 'Work', question: 'Who is your employer (or school, if you study)?',
    aliases: ['employer', 'employer name', 'employers name', 'name of employer', 'employers name name of educational establishment', 'employer or school', 'company employer', 'present employer or school name', 'name des arbeitgebers', 'nom de l employeur'],
    scoped: [{ subject: 'work', aliases: ['name', 'company name', 'company', 'organisation', 'organization', 'nom', 'name of company', 'name of company institute school', 'name of organisation'] }] },
  { key: 'work.address', label: 'Employer address', type: 'text', group: 'Work', question: "What is your employer's address (building, street, area)?",
    aliases: ['employer address', 'employers address', 'address of employer', 'work address', 'business address'], scoped: [{ subject: 'work', aliases: ['address', 'address of company', 'address of company institute school', 'street address', 'address line 1', 'adresse'] }] },
  { key: 'work.street', label: 'Employer street', type: 'text', group: 'Work', question: "What street is your employer on?", aliases: [], scoped: [{ subject: 'work', aliases: ['street', 'strasse', 'rue'] }] },
  { key: 'work.houseNumber', label: 'Employer building number', type: 'text', group: 'Work', question: "What is your employer's building number?", aliases: [], scoped: [{ subject: 'work', aliases: ['house number', 'building number', 'hausnummer'] }] },
  { key: 'work.city', label: 'Employer city', type: 'text', group: 'Work', question: 'Which city is your employer in?', aliases: ['employer city'], scoped: [{ subject: 'work', aliases: ['city', 'town', 'town city', 'city town', 'ort', 'stadt', 'ville'] }] },
  { key: 'work.postalCode', label: 'Employer postal code', type: 'text', group: 'Work', question: "What is your employer's postal code?", aliases: [], scoped: [{ subject: 'work', aliases: ['postal code', 'postcode', 'zip code', 'plz', 'postleitzahl', 'code postal'] }] },
  { key: 'work.country', label: 'Employer country', type: 'country', group: 'Work', question: 'Which country is your employer in?', aliases: [], scoped: [{ subject: 'work', aliases: ['country', 'land', 'pays'] }] },
  { key: 'work.phone', label: 'Employer phone', type: 'phone', group: 'Work', question: "What is your employer's phone number?",
    aliases: ['employer phone', 'work phone number', 'work phone', 'employers telephone number'], scoped: [{ subject: 'work', aliases: ['phone', 'phone number', 'telephone', 'telephone number', 'telephone mobile number', 'telefon', 'telefon mobilfunknummer'] }] },
  { key: 'work.startDate', label: 'Job start date', type: 'date', group: 'Work', question: 'When did you start this job?',
    aliases: ['employment start date', 'date employment started', 'employed since', 'joined on', 'when did you start this job', 'when did you start working for this employer', 'date you started work'], scoped: [{ subject: 'work', aliases: ['start date', 'from'] }] },
  { key: 'work.monthlyIncome', label: 'Monthly income', type: 'money', group: 'Work', question: 'What is your monthly income, with currency?',
    aliases: ['monthly income', 'monthly salary', 'monthly income in local currency', 'net monthly salary', 'gross monthly salary', 'salary', 'monthly income in local currency if employed'] },

  { key: 'trip.purpose', label: 'Purpose of trip', type: 'enum', group: 'Trip', question: 'What is the main purpose of this trip?',
    aliases: ['purpose of journey', 'purposes of the journey', 'purpose of the journey', 'main purpose of the journey', 'purpose of trip', 'purpose of trip to the u s', 'purpose of travel', 'purpose of visit', 'main reason for your visit', 'zweck der reise', 'hauptzwecke der reise', 'motif du voyage', 'motif principal du voyage', 'objet du voyage'],
    values: { tourism: ['tourism', 'tourist', 'holiday', 'vacation', 'leisure', 'tourism pleasure', 'tourismus', 'tourisme'], business: ['business', 'geschaftsreise', 'affaires'], family: ['visiting family or friends', 'visit to family or friends', 'family visit', 'besuch von familie freunden', 'visite a la famille ou a des amis'], study: ['study', 'studies', 'studium', 'etudes'], medical: ['medical reasons', 'medical treatment', 'medical', 'gesundheitliche grunde', 'raisons medicales'], cultural: ['cultural', 'kultur', 'culturel'], sports: ['sports', 'sport'], official: ['official visit', 'offizieller besuch'], transit: ['airport transit', 'transit'] } },
  { key: 'trip.destination', label: 'Main destination', type: 'country', group: 'Trip', question: 'Which country is your main destination?',
    aliases: ['main travel destination', 'main destination', 'member state of main destination', 'main travel destinations', 'destination country', 'country of destination', 'hauptreiseziel', 'pays de destination principale', 'etat membre de destination principale'] },
  { key: 'trip.firstEntry', label: 'Country of first entry', type: 'country', group: 'Trip', question: 'Which country will you enter first?',
    aliases: ['member state of first entry', 'country of first entry', 'first entry', 'mitgliedstaat der ersten einreise', 'etat membre de premiere entree'] },
  { key: 'trip.entries', label: 'Number of entries', type: 'enum', group: 'Trip', question: 'How many entries do you need?',
    aliases: ['number of entries requested', 'number of entries', 'entries requested', 'anzahl der beantragten einreisen', 'nombre d entrees demandees'],
    values: { single: ['single entry', 'single', 'one', '1', 'einmalig', 'einmalige einreise', 'une entree', 'une'], two: ['two entries', 'double entry', 'double', 'two', '2', 'zweimalig', 'deux entrees', 'deux'], multiple: ['multiple entries', 'multiple entry', 'multiple', 'mehrmalig', 'mehrfache einreise', 'multiples entrees', 'multiples'] } },
  { key: 'trip.arrival', label: 'Arrival date', type: 'date', group: 'Trip', question: 'What date do you arrive?',
    aliases: ['arrival date', 'date of arrival', 'intended date of arrival', 'intended date of arrival for the first intended stay in the schengen area', 'date you plan to arrive', 'date you plan to arrive in the uk', 'planned arrival date', 'travel start date', 'outbound', 'departing flight', 'geplantes ankunftsdatum', 'date d arrivee', 'date d arrivee prevue', 'date of entry'] },
  { key: 'trip.departure', label: 'Departure date', type: 'date', group: 'Trip', question: 'What date do you leave?',
    aliases: ['departure date', 'date of departure', 'intended date of departure', 'intended date of departure from the schengen area after the first intended stay', 'date you plan to leave', 'date you plan to leave the uk', 'date of departure from u s', 'planned departure date', 'travel end date', 'return', 'return date', 'return flight', 'geplantes abreisedatum', 'date de depart', 'date de depart prevue', 'date of exit'] },
  { key: 'trip.days', label: 'Length of stay (days)', type: 'number', group: 'Trip', question: 'How many days will you stay?',
    aliases: ['duration of stay', 'length of stay', 'number of days', 'duration of the intended stay', 'intended length of stay', 'period of stay', 'intended period of stay', 'duration of stay in days', 'dauer des aufenthalts', 'duree du sejour'] },
  { key: 'trip.city', label: 'Cities you will visit', type: 'text', group: 'Trip', question: 'Which cities will you visit?',
    aliases: ['cities you plan to visit', 'locations you plan to visit', 'places to be visited', 'itinerary', 'provide the locations you plan to visit in the u s'] },

  { key: 'stay.kind', label: 'Type of accommodation', type: 'enum', group: 'Stay', question: 'Are you staying in a hotel, or with someone who invited you?',
    aliases: ['type of reference', 'type of accommodation', 'accommodation type', 'reference type'],
    values: { hotel: ['hotel', 'hotel accommodation', 'hotel or temporary accommodation', 'temporary accommodation'], person: ['inviting person', 'private host', 'friend or family'], organisation: ['inviting organisation', 'inviting company organisation', 'company'] } },
  { key: 'stay.name', label: 'Accommodation', type: 'text', group: 'Stay', question: 'Where are you staying? Give the hotel name or your host.',
    aliases: ['name of hotel or host', 'name of the organisation company or hotel', 'hotel or host', 'name of hotel or inviting person', 'name of hotel', 'hotel name', 'accommodation name', 'name of accommodation', 'name of hotel or accommodation', 'hotel', 'property', 'property name', 'surname and first name of the inviting person s in the member state s if not applicable name of hotel s', 'nom de l hotel'],
    scoped: [{ subject: 'stay', aliases: ['name', 'nom'] }] },
  { key: 'stay.address', label: 'Accommodation address', type: 'text', group: 'Stay', question: 'What is the address where you are staying?',
    aliases: ['address where you will stay in the u s', 'accommodation address', 'hotel address', 'address of hotel', 'address during stay', 'address of accommodation'], scoped: [{ subject: 'stay', aliases: ['address', 'street', 'street address', 'address line 1', 'street address line 1', 'adresse', 'strasse'] }] },
  { key: 'stay.street', label: 'Accommodation street', type: 'text', group: 'Stay', question: 'Which street is the accommodation on?', aliases: ['hotel street'] },
  { key: 'stay.houseNumber', label: 'Accommodation house number', type: 'text', group: 'Stay', question: "What is the accommodation's house number?", aliases: ['hotel house number'], scoped: [{ subject: 'stay', aliases: ['house number', 'house no', 'hausnummer', 'numero'] }] },
  { key: 'stay.country', label: 'Accommodation country', type: 'country', group: 'Stay', question: 'Which country is the accommodation in?', aliases: ['hotel country'], scoped: [{ subject: 'stay', aliases: ['country', 'land', 'pays'] }] },
  { key: 'stay.city', label: 'Accommodation city', type: 'text', group: 'Stay', question: 'Which city are you staying in?', aliases: [], scoped: [{ subject: 'stay', aliases: ['city', 'town', 'town city', 'city town', 'ort', 'ville'] }] },
  { key: 'stay.postalCode', label: 'Accommodation postal code', type: 'text', group: 'Stay', question: 'What is the postal code where you are staying?', aliases: [], scoped: [{ subject: 'stay', aliases: ['postal code', 'postcode', 'zip code', 'zip code if known', 'plz', 'code postal'] }] },
  { key: 'stay.phone', label: 'Accommodation phone', type: 'phone', group: 'Stay', question: "What is the accommodation's phone number?", aliases: ['hotel phone', 'hotel telephone', 'contact number at destination'], scoped: [{ subject: 'stay', aliases: ['contact number', 'phone', 'phone number', 'telephone', 'telephone number', 'telefon'] }] },
  { key: 'stay.email', label: 'Accommodation email', type: 'email', group: 'Stay', question: "What is the accommodation's email?", aliases: ['hotel email'], scoped: [{ subject: 'stay', aliases: ['email', 'e mail', 'email address'] }] },
  { key: 'stay.reference', label: 'Reservation number', type: 'text', group: 'Stay', question: 'What is the reservation number?', aliases: ['hotel reservation number', 'reservation number', 'booking reference', 'hotel booking number'] },
  { key: 'stay.checkIn', label: 'Check-in', type: 'date', group: 'Stay', question: 'When do you check in?', aliases: ['check in', 'check in date', 'arrival at hotel'] },
  { key: 'stay.checkOut', label: 'Check-out', type: 'date', group: 'Stay', question: 'When do you check out?', aliases: ['check out', 'check out date'] },

  { key: 'funding.payer', label: 'Who pays', type: 'enum', group: 'Money', question: 'Who is paying for the trip?',
    aliases: ['travel and living costs during the applicant s stay are being covered by', 'cost of travelling and living during the applicant s stay is covered', 'who is paying for your trip', 'person entity paying for your trip', 'costs covered by', 'kosten werden getragen', 'frais de voyage et de subsistance durant le sejour', 'who will pay for your trip', 'how will the stay be funded'],
    values: { self: ['by the applicant himself herself', 'the applicant him herself', 'applicant', 'self', 'myself', 'me', 'antragsteller selbst', 'par vous meme', 'i will pay for it myself'], sponsor: ['by a sponsor', 'a third party', 'sponsor', 'other person', 'someone else', 'host company organisation', 'a third party host company organisation please specify', 'par un garant'] } },
  { key: 'funding.means', label: 'Means of support', type: 'enum', group: 'Money', question: 'How will you pay during the trip?',
    aliases: ['means of support', 'means of subsistence', 'means of subsistence provided by the applicant', 'mittel zur bestreitung des lebensunterhalts', 'moyens de subsistance'],
    values: { card: ['credit card', 'credit cards', 'kreditkarte', 'carte de credit'], cash: ['cash', 'bargeld', 'argent liquide'], prepaidStay: ['pre paid accommodation', 'prepaid accommodation', 'vorab bezahlte unterkunft'], prepaidTransport: ['pre paid transport', 'prepaid transport'] } },
  { key: 'funding.tripBudget', label: 'Trip budget', type: 'money', group: 'Money', question: 'How much do you plan to spend on this trip, with currency?',
    aliases: ['how much money are you planning to spend on your visit', 'trip budget', 'estimated cost of trip', 'planned spend'] },
  { key: 'funding.balance', label: 'Bank balance', type: 'money', group: 'Money', question: 'What is your closing bank balance, with currency?',
    aliases: ['closing balance', 'available balance', 'balance at end of period', 'current balance', 'bank balance'] },
  { key: 'funding.statementDate', label: 'Statement date', type: 'date', group: 'Money', question: 'What date does your latest bank statement run to?',
    aliases: ['statement date', 'statement to', 'period end', 'statement period end'] },

  { key: 'insurance.provider', label: 'Insurer', type: 'text', group: 'Insurance', question: 'Who is your travel insurer?', aliases: ['insurance company', 'insurer', 'insurance provider', 'name of insurance company', 'versicherung'], scoped: [{ subject: 'insurance', aliases: ['name', 'company', 'provider'] }] },
  { key: 'insurance.policy', label: 'Policy number', type: 'text', group: 'Insurance', question: 'What is your insurance policy number?', aliases: ['policy number', 'policy no', 'insurance policy number', 'certificate number'], scoped: [{ subject: 'insurance', aliases: ['number'] }] },
  { key: 'insurance.coverage', label: 'Medical coverage', type: 'money', group: 'Insurance', question: 'How much medical cover does your policy give, with currency?', aliases: ['medical coverage', 'coverage amount', 'medical expenses cover', 'sum insured', 'maximum cover', 'medical cover', 'cover limit'] },
  { key: 'insurance.from', label: 'Insurance starts', type: 'date', group: 'Insurance', question: 'What date does your insurance start?', aliases: ['cover starts', 'cover from', 'insurance start date', 'policy start date'], scoped: [{ subject: 'insurance', aliases: ['valid from', 'from', 'start date'] }] },
  { key: 'insurance.to', label: 'Insurance ends', type: 'date', group: 'Insurance', question: 'What date does your insurance end?', aliases: ['cover ends', 'cover to', 'cover until', 'insurance end date', 'policy end date'], scoped: [{ subject: 'insurance', aliases: ['valid until', 'valid to', 'to', 'until', 'end date'] }] },

  { key: 'history.fingerprints', label: 'Fingerprints given before', type: 'bool', group: 'History', askOnly: true, question: 'Have you given fingerprints for a Schengen visa before?',
    aliases: ['fingerprints collected previously for the purpose of applying for a schengen visa', 'have your fingerprints been collected previously for the purpose of applying for a schengen visa', 'wurden ihre fingerabdrucke bereits', 'empreintes digitales relevees precedemment', 'have you been ten printed'] },
  { key: 'history.visaSticker', label: 'Previous visa number', type: 'text', group: 'History', question: 'What is the number on your last visa sticker?', aliases: ['visa sticker number if known', 'visa sticker number', 'previous visa number', 'number of last visa'] },
  { key: 'history.refused', label: 'Refused a visa before', type: 'bool', group: 'History', askOnly: true, question: 'Have you ever been refused a visa or entry to any country?',
    aliases: ['have you ever been refused a visa', 'have you been refused a visa before', 'have you ever been refused a u s visa', 'have you ever been refused a visa for any country', 'refused entry at the border', 'visa refusal', 'previously refused a visa', 'have you ever been refused a visa or entry to any country'] },
  { key: 'history.convicted', label: 'Criminal conviction', type: 'bool', group: 'History', askOnly: true, question: 'Have you ever been convicted of a criminal offence in any country?',
    aliases: ['have you ever been convicted of a criminal offence', 'criminal conviction', 'have you ever been arrested or convicted', 'have you ever been arrested or convicted for any offense or crime', 'criminal record'] },
  { key: 'history.overstayed', label: 'Overstayed a visa', type: 'bool', group: 'History', askOnly: true, question: 'Have you ever stayed in a country longer than your visa allowed?',
    aliases: ['have you ever overstayed a visa', 'have you ever overstayed', 'stayed beyond the validity of a visa', 'remained beyond your visa validity'] },

  { key: 'family.fatherName', label: "Father's full name", type: 'text', group: 'Family', question: "What is your father's full name?", aliases: ['fathers name', 'fathers full name', 'full name of father', 'name of father'] },
  { key: 'family.motherName', label: "Mother's full name", type: 'text', group: 'Family', question: "What is your mother's full name?", aliases: ['mothers name', 'mothers full name', 'full name of mother', 'name of mother', 'mothers maiden name'] },
]

for (const [key, x] of Object.entries(INTL)) {
  const f = FACTS.find((d) => d.key === key)!
  f.aliases.push(...(x.aliases ?? []))
  if (x.scoped) (f.scoped ??= [{ subject: key.startsWith('passport') ? 'passport' : 'applicant', aliases: [] }])[0].aliases.push(...x.scoped)
  for (const [v, names] of Object.entries(x.values ?? {})) f.values![v].push(...names)
}

export const FACT_BY_KEY = new Map(FACTS.map((f) => [f.key, f]))

export type FactValue = string | boolean | number

export type Provenance =
  | { kind: 'document'; docId: string; docName: string; quote: string; page?: number; check?: string }
  | { kind: 'user' }
  | { kind: 'derived'; from: string[] }

export interface Fact {
  key: string
  value: FactValue
  source: Provenance
  /** verified: checksum-proved, or confirmed by the applicant. read: taken from a document, not yet confirmed. */
  status: 'verified' | 'read'
  at: string
}

export interface FactSheet {
  facts: Record<string, Fact>
  /** Every distinct value seen for a key, so disagreements between documents surface instead of being overwritten. */
  candidates: Record<string, Fact[]>
  /** Portal questions outside the table, answered once by the applicant and reused. */
  custom: Record<string, { question: string; value: string }>
}

export const emptySheet = (): FactSheet => ({ facts: {}, candidates: {}, custom: {} })

const rank = (f: Fact) => (f.source.kind === 'user' ? 3 : f.status === 'verified' ? 2 : f.source.kind === 'document' ? 1 : 0)

const comparable = (v: FactValue) => String(v).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')

export function addFact(sheet: FactSheet, fact: Fact): FactSheet {
  const def = FACT_BY_KEY.get(fact.key)
  if (!def) throw new Error(`Unknown fact: ${fact.key}`)
  if (def.askOnly && fact.source.kind !== 'user') return sheet
  const sameSource = (f: Fact) =>
    f.source.kind === fact.source.kind && (f.source.kind !== 'document' || fact.source.kind !== 'document' || f.source.docId === fact.source.docId)
  const candidates = [...(sheet.candidates[fact.key] ?? []).filter((f) => !sameSource(f)), fact]
  const current = sheet.facts[fact.key]
  const wins = !current || sameSource(current) || rank(fact) >= rank(current)
  return {
    ...sheet,
    facts: wins ? { ...sheet.facts, [fact.key]: fact } : sheet.facts,
    candidates: { ...sheet.candidates, [fact.key]: candidates },
  }
}

export function removeDocumentFacts(sheet: FactSheet, docId: string): FactSheet {
  const candidates: FactSheet['candidates'] = {}
  const facts: FactSheet['facts'] = {}
  for (const [k, list] of Object.entries(sheet.candidates)) {
    const kept = list.filter((f) => !(f.source.kind === 'document' && f.source.docId === docId))
    if (!kept.length) continue
    candidates[k] = kept
    facts[k] = [...kept].sort((a, b) => rank(b) - rank(a))[0]
  }
  return { ...sheet, facts, candidates }
}

/** Documents that disagree, unless the applicant has already settled it. */
export function conflicts(sheet: FactSheet): { key: string; options: Fact[] }[] {
  const out: { key: string; options: Fact[] }[] = []
  for (const [key, list] of Object.entries(sheet.candidates)) {
    if (key === 'identity.fullName' || list.some((f) => f.source.kind === 'user')) continue
    const distinct = new Map(list.map((f) => [comparable(f.value), f]))
    if (distinct.size > 1) out.push({ key, options: [...distinct.values()] })
  }
  return out
}

const DAY = 86_400_000

/** Facts that follow from others by arithmetic or equality. Computed on read, never stored. */
export function withDerived(sheet: FactSheet, now = new Date().toISOString()): Record<string, Fact> {
  const f = { ...sheet.facts }
  const derive = (key: string, value: FactValue | undefined, from: string[]) => {
    if (value === undefined || value === '' || f[key]) return
    f[key] = { key, value, source: { kind: 'derived', from }, status: from.every((k) => f[k]?.status === 'verified') ? 'verified' : 'read', at: now }
  }
  const s = (k: string) => (f[k] ? String(f[k].value) : undefined)
  if (s('identity.givenNames') && s('identity.surname')) derive('identity.fullName', `${s('identity.givenNames')} ${s('identity.surname')}`, ['identity.givenNames', 'identity.surname'])
  if (s('trip.arrival') && s('trip.departure')) {
    const days = Math.round((Date.parse(s('trip.departure')!) - Date.parse(s('trip.arrival')!)) / DAY) + 1
    if (days > 0) derive('trip.days', days, ['trip.arrival', 'trip.departure'])
  }
  if (s('identity.nationality') && s('contact.country')) derive('contact.abroad', s('identity.nationality') !== s('contact.country'), ['identity.nationality', 'contact.country'])
  if (s('contact.houseNumber') && s('contact.street')) derive('contact.addressLine', `${s('contact.houseNumber')} ${s('contact.street')}`, ['contact.houseNumber', 'contact.street'])
  // "Gartenstrasse 14", "14 Garden Street". Anything less plain stays whole.
  const at = s('stay.address')?.split(',')[0].trim(), sn = at?.match(/^(\D{3,}?)\s+(\d+\s?[a-z]?)$/i), ns = at?.match(/^(\d+[a-z]?)\s+(\D{3,})$/i)
  if (sn || ns) { derive('stay.street', sn ? sn[1] : ns![2], ['stay.address']); derive('stay.houseNumber', sn ? sn[2] : ns![1], ['stay.address']) }
  if (s('stay.city') || at) derive('stay.country', s('trip.destination'), ['trip.destination'])
  if (s('work.houseNumber') && s('work.street')) derive('work.address', `${s('work.houseNumber')} ${s('work.street')}`, ['work.houseNumber', 'work.street'])
  return f
}
