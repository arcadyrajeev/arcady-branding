// app/page.tsx

import Footer from "./components/Footer";
import { HeroWarpVideo } from "./components/HeroWarpedVideo";
import HomeHero from "./components/HomeHero";
import Navbar from "./components/Navbar";
import Process from "./components/Process";
import SelectedWorks from "./components/SelectedWorks";
import TrustedBySection from "./components/TrustedBySection";
import TrustedSection from "./components/TrustedSection";
import Values from "./components/Values";

export default function Home() {
  return (
    <main>
      <Navbar />
      <HomeHero />
      {/* <HeroWarpVideo videoSrc="/showreel.webm" /> */}

      <Values />
      <TrustedBySection />
      <SelectedWorks />
      <Process />
      <TrustedSection />
      <Footer image="/images/footer/footer-default.png" />
    </main>
  );
}
