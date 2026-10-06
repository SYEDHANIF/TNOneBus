import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Login from "@/pages/Login";
import Home from "@/pages/Home";
import SearchPage from "@/pages/Search";
import TripDetails from "@/pages/TripDetails";
import Checkout from "@/pages/Checkout";
import Ticket from "@/pages/Ticket";
import MyTrips from "@/pages/MyTrips";
import Track from "@/pages/Track";
import SafetyPage from "@/pages/SafetyPage";
import Profile, { Notifications } from "@/pages/Profile";
import Demo from "@/pages/Demo";
import ShareView from "@/pages/ShareView";
import { OperatorPortal, CommandCenter, SafetyConsole, AdminSettings } from "@/pages/Dashboards";

function P({ children, roles }) {
  return <ProtectedRoute roles={roles}>{children}</ProtectedRoute>;
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/share/:token" element={<ShareView />} />

          <Route path="/" element={<P><Home /></P>} />
          <Route path="/search" element={<P><SearchPage /></P>} />
          <Route path="/trip/:id" element={<P><TripDetails /></P>} />
          <Route path="/checkout/:holdId" element={<P><Checkout /></P>} />
          <Route path="/ticket/:bookingId" element={<P><Ticket /></P>} />
          <Route path="/trips" element={<P><MyTrips /></P>} />
          <Route path="/track" element={<P><Track /></P>} />
          <Route path="/track/:tripId" element={<P><Track /></P>} />
          <Route path="/safety" element={<P><SafetyPage /></P>} />
          <Route path="/profile" element={<P><Profile /></P>} />
          <Route path="/notifications" element={<P><Notifications /></P>} />
          <Route path="/demo" element={<P><Demo /></P>} />

          <Route path="/operator" element={<P roles={["operator", "admin"]}><OperatorPortal /></P>} />
          <Route path="/admin" element={<P roles={["admin"]}><CommandCenter /></P>} />
          <Route path="/admin/settings" element={<P roles={["admin"]}><AdminSettings /></P>} />
          <Route path="/safety-console" element={<P roles={["safety_officer", "admin"]}><SafetyConsole /></P>} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
