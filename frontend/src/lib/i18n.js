import React, { createContext, useContext, useState, useCallback } from "react";

const DICT = {
  en: {
    appName: "TN OneBus AI", tagline: "One Search. One Ticket. One Safe Journey. One AI Assistant.",
    home: "Home", trips: "Trips", track: "Track", ai: "Ask AI", safety: "Safety",
    from: "From", to: "To", date: "Date", searchBuses: "Search Buses", swap: "Swap",
    signIn: "Sign In", signUp: "Create Account", email: "Email", password: "Password", name: "Full Name", phone: "Phone",
    logout: "Log out", profile: "Profile", language: "Language",
    departure: "Departure", arrival: "Arrival", fareFrom: "Fare from", seatsLeft: "seats left",
    reliability: "Reliability", viewSeats: "View Seats & Book", aiRecommend: "AI Recommended",
    selectSeat: "Select Seat", passengerDetails: "Passenger Details", continue: "Continue",
    holdExpires: "Seat held - expires in", pay: "Pay Now", payment: "Payment",
    bookingConfirmed: "Booking Confirmed", ticket: "Ticket", myTrips: "My Trips",
    liveTracking: "Live Tracking", eta: "Predictive ETA", journeyMode: "Journey Mode",
    safeJourney: "Safe Journey", shareTrip: "Share Trip", sos: "SOS", silentAlert: "Silent Alert",
    trustedContacts: "Trusted Contacts", cancel: "Cancel", refund: "Refund", upcoming: "Upcoming",
    completed: "Completed", cancelled: "Cancelled", noResults: "No buses found for this search.",
    askPlaceholder: "Ask about your bus, refund, seat, safety…", send: "Send",
    window: "Window", aisle: "Aisle", lower: "Lower", upper: "Upper", available: "Available",
    booked: "Booked", held: "Held", women: "Women reserved", accessible: "Accessible",
    smartSeat: "Smart Seat Advisor", government: "Government", private: "Private (Demo)",
    demoMode: "Demo Mode", commandCenter: "Command Center", operatorPortal: "Operator Portal",
    safetyConsole: "Safety Console", loading: "Loading…", retry: "Retry", confirm: "Confirm",
    whereToToday: "Where to today?", popularRoutes: "Popular routes", namma: "Namma TN Bus",
  },
  ta: {
    appName: "டிஎன் ஒன்பஸ் AI", tagline: "ஒரே தேடல். ஒரே டிக்கெட். ஒரே பாதுகாப்பு பயணம். ஒரே AI உதவியாளர்.",
    home: "முகப்பு", trips: "பயணங்கள்", track: "கண்காணி", ai: "AI கேள்", safety: "பாதுகாப்பு",
    from: "இருந்து", to: "வரை", date: "தேதி", searchBuses: "பேருந்துகளை தேடு", swap: "மாற்று",
    signIn: "உள்நுழை", signUp: "கணக்கை உருவாக்கு", email: "மின்னஞ்சல்", password: "கடவுச்சொல்", name: "முழு பெயர்", phone: "தொலைபேசி",
    logout: "வெளியேறு", profile: "சுயவிவரம்", language: "மொழி",
    departure: "புறப்பாடு", arrival: "வருகை", fareFrom: "கட்டணம்", seatsLeft: "இருக்கைகள்",
    reliability: "நம்பகத்தன்மை", viewSeats: "இருக்கைகள் & முன்பதிவு", aiRecommend: "AI பரிந்துரை",
    selectSeat: "இருக்கை தேர்வு", passengerDetails: "பயணிகள் விவரம்", continue: "தொடர்",
    holdExpires: "இருக்கை பிடிக்கப்பட்டது - காலாவதி", pay: "இப்போது செலுத்து", payment: "கட்டணம்",
    bookingConfirmed: "முன்பதிவு உறுதி", ticket: "டிக்கெட்", myTrips: "என் பயணங்கள்",
    liveTracking: "நேரடி கண்காணிப்பு", eta: "கணிப்பு வருகை நேரம்", journeyMode: "பயண முறை",
    safeJourney: "பாதுகாப்பு பயணம்", shareTrip: "பயணம் பகிர்", sos: "அவசரம்", silentAlert: "அமைதி எச்சரிக்கை",
    trustedContacts: "நம்பிக்கை தொடர்புகள்", cancel: "ரத்து", refund: "பணம் திரும்ப", upcoming: "வரவிருக்கும்",
    completed: "நிறைவு", cancelled: "ரத்து", noResults: "இந்த தேடலுக்கு பேருந்துகள் இல்லை.",
    askPlaceholder: "உங்கள் பேருந்து, பணம் திரும்ப, இருக்கை, பாதுகாப்பு பற்றி கேளுங்கள்…", send: "அனுப்பு",
    window: "ஜன்னல்", aisle: "நடைபாதை", lower: "கீழ்", upper: "மேல்", available: "கிடைக்கும்",
    booked: "முன்பதிவு", held: "பிடிக்கப்பட்டது", women: "பெண்கள்", accessible: "அணுகல்",
    smartSeat: "ஸ்மார்ட் இருக்கை ஆலோசகர்", government: "அரசு", private: "தனியார் (டெமோ)",
    demoMode: "டெமோ முறை", commandCenter: "கட்டளை மையம்", operatorPortal: "ஆபரேட்டர் போர்டல்",
    safetyConsole: "பாதுகாப்பு கன்சோல்", loading: "ஏற்றுகிறது…", retry: "மீண்டும்", confirm: "உறுதி",
    whereToToday: "இன்று எங்கே செல்ல?", popularRoutes: "பிரபல வழிகள்", namma: "நம்ம டிஎன் பஸ்",
  },
};

const I18nCtx = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLang] = useState(localStorage.getItem("onebus_lang") || "en");
  const change = useCallback((l) => { setLang(l); localStorage.setItem("onebus_lang", l); }, []);
  const t = useCallback((k) => DICT[lang][k] ?? DICT.en[k] ?? k, [lang]);
  return <I18nCtx.Provider value={{ lang, setLang: change, t }}>{children}</I18nCtx.Provider>;
}

export const useI18n = () => useContext(I18nCtx);
