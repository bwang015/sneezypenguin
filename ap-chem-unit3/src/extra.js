window.FORMULAS=[
{h:'Gases',rows:[
['Ideal gas law','PV = nRT','n in mol, T in K. R below.','g'],
['Combined gas law','P<sub>1</sub>V<sub>1</sub>/T<sub>1</sub> = P<sub>2</sub>V<sub>2</sub>/T<sub>2</sub>','fixed n; T in kelvin','g'],
['Dalton’s law','P<sub>total</sub> = P<sub>A</sub> + P<sub>B</sub> + P<sub>C</sub> + …','partial pressures add','g'],
['Partial pressure','P<sub>A</sub> = P<sub>total</sub> × X<sub>A</sub>','X<sub>A</sub> = moles A ÷ total moles','g'],
['Moles from mass','n = m / M','M = molar mass (g/mol)','g'],
['Density','D = m / V','gas density: D = PM/RT (derived — memorize)','g'],
['Molar mass from gas data','M = DRT / P','derived from PV = nRT','m'],
['Kinetic energy','KE = ½ m v<sup>2</sup>','same T → same average KE for all gases','g'],
['KE and temperature','average KE ∝ T (kelvin)','speed ∝ √(T/m)','m'],
['Boyle / Charles / Avogadro','P ∝ 1/V ; V ∝ T ; V ∝ n','each with the other variables fixed','m']]},
{h:'Solutions',rows:[
['Molarity','M = n<sub>solute</sub> / L<sub>solution</sub>','mol/L','g'],
['Dilution','M<sub>1</sub>V<sub>1</sub> = M<sub>2</sub>V<sub>2</sub>','moles of solute conserved','m'],
['Particles from moles','N = n × 6.022 × 10²³','Avogadro’s number is given','m'],
['Ions from formula','1 M CaCl<sub>2</sub> → 1 M Ca<sup>2+</sup> + 2 M Cl<sup>−</sup>','count the subscripts','m']]},
{h:'Light, spectroscopy and Coulomb',rows:[
['Wave equation','c = λν','λ in m, ν in s⁻¹ (Hz)','g'],
['Photon energy','E = hν = hc/λ','per photon; × N<sub>A</sub> for per mole','g'],
['Beer–Lambert law','A = εbc','A unitless; ε in L·mol⁻¹·cm⁻¹; b in cm','g'],
['Coulomb’s law','F ∝ q<sub>1</sub>q<sub>2</sub> / r<sup>2</sup>','sets strength of IMFs and ionic bonds','g'],
['Retention factor','R<sub>f</sub> = d<sub>spot</sub> / d<sub>solvent front</sub>','between 0 and 1','m'],
['Photoelectric (bonus)','KE<sub>max</sub> = hν − Φ','not required by the CED','m']]},
{h:'Constants & conversions (AP sheet values)',rows:[
['Gas constant R','0.08206 L·atm·mol⁻¹·K⁻¹ &nbsp;=&nbsp; 8.314 J·mol⁻¹·K⁻¹','choose the version that matches your units','g'],
['STP','273.15 K and 1.0 atm','ideal gas ≈ 22.4 L/mol','g'],
['Pressure','1 atm = 760 mm Hg = 760 torr','1 atm ≈ 101.3 kPa','g'],
['Temperature','K = °C + 273.15','','g'],
['Planck’s constant h','6.626 × 10⁻³⁴ J·s','','g'],
['Speed of light c','2.998 × 10⁸ m/s','often rounded to 3.00 × 10⁸','g'],
['Avogadro’s number','6.022 × 10²³ mol⁻¹','','g'],
['Metric prefixes','nano (n) 10⁻⁹ · micro (μ) 10⁻⁶ · milli (m) 10⁻³ · centi (c) 10⁻²','1 nm = 10⁻⁹ m','g']]}
];
window.RESOURCES=[
['https://chemistry-teaching-resources.com/Resources/APNotes/Unit3/Unit_3_Student_Notes_With_Questions.pdf','Gordon Watson — Unit 3 Student Notes (with questions) [PDF]','Detailed notes and practice problems for every topic 3.1–3.13. CC BY-NC-SA 4.0.'],
['https://chemistry-teaching-resources.com/APChemUnit3.html','Gordon Watson — Unit 3 resource page','Notes without answers, a questions-only PDF (MC &amp; FRQ), whiteboards, and videos.'],
['https://chemistry-teaching-resources.com/Resources/APNotes/Unit3/Unit_3_Questions_Only.pdf','Unit 3 MC &amp; FRQ questions only [PDF]','Extra practice questions to try after this guide.'],
['https://apcentral.collegeboard.org/media/pdf/ap-chemistry-course-and-exam-description.pdf?course=ap-chemistry','College Board — AP Chemistry Course and Exam Description (CED) [PDF]','The official learning objectives for Unit 3 (pages ~53–72), the equation sheet, and the exclusions.'],
['https://apcentral.collegeboard.org/media/pdf/ap-chemistry-course-at-a-glance.pdf','College Board — AP Chemistry Course at a Glance [PDF]','Unit weightings: Unit 3 is 18–22% of the exam, about 14–15 class periods.'],
['https://apstudents.collegeboard.org/courses/ap-chemistry','College Board — AP Chemistry student page','AP Classroom has the official Unit 3 Progress Check (ask your teacher for access).']
];
window.FRQS=[
{title:'Boiling points and intermolecular forces',topics:'3.1',stem:'<p>The table gives boiling points for three compounds of similar molar mass.</p><table><tr><th>Compound</th><th>Formula</th><th>Molar mass (g/mol)</th><th>Boiling point (°C)</th></tr><tr><td>Propane</td><td>CH<sub>3</sub>CH<sub>2</sub>CH<sub>3</sub></td><td>44</td><td>−42</td></tr><tr><td>Dimethyl ether</td><td>CH<sub>3</sub>OCH<sub>3</sub></td><td>46</td><td>−24</td></tr><tr><td>Ethanol</td><td>CH<sub>3</sub>CH<sub>2</sub>OH</td><td>46</td><td>78</td></tr></table>',
parts:[
{q:'Identify the strongest type of intermolecular force in a pure sample of each compound.',a:'Propane: London dispersion forces (nonpolar). Dimethyl ether: dipole–dipole (it is polar, bent at O) plus LDF. Ethanol: hydrogen bonding (H bonded to O, with lone pairs on O of neighbors), plus dipole–dipole and LDF.'},
{q:'Explain why dimethyl ether has a higher boiling point than propane even though their molar masses are almost equal.',a:'Similar molar mass and electron count means similar LDF. Dimethyl ether is polar, so its molecules also attract each other by permanent dipole–dipole forces. Extra attractions must be overcome to vaporize it, so it boils at a higher temperature.'},
{q:'Explain, in terms of particles, why ethanol boils much higher than dimethyl ether, which has the same molecular formula.',a:'Ethanol has an O–H bond: the δ+ H on one molecule is attracted to a lone pair on the O of a neighboring molecule (hydrogen bond), a much stronger attraction than dipole–dipole. Dimethyl ether has no H on O (the H atoms are on carbon), so it cannot hydrogen-bond with itself. Much more energy is needed to separate ethanol molecules.'},
{q:'Predict whether 1-butanol (CH<sub>3</sub>CH<sub>2</sub>CH<sub>2</sub>CH<sub>2</sub>OH) has a higher or lower boiling point than ethanol, and justify your prediction.',a:'Higher (it actually boils near 117 °C). Both hydrogen-bond, but butanol has two more CH<sub>2</sub> groups: more electrons and more surface area give stronger London dispersion forces in addition to the hydrogen bonding.'}]},
{title:'Four unknown solids',topics:'3.2',stem:'<p>Four white-to-gray solids were tested at 25 °C.</p><table><tr><th>Solid</th><th>Melting point (°C)</th><th>Conducts as solid</th><th>Conducts when molten/dissolved</th><th>When struck with a hammer</th></tr><tr><td>1</td><td>801</td><td>no</td><td>yes</td><td>shatters</td></tr><tr><td>2</td><td>1710</td><td>no</td><td>no (insoluble)</td><td>very hard; does not deform</td></tr><tr><td>3</td><td>80</td><td>no</td><td>no</td><td>soft; crumbles</td></tr><tr><td>4</td><td>1085</td><td>yes</td><td>yes</td><td>flattens without breaking</td></tr></table>',
parts:[
{q:'Classify each solid as ionic, covalent network, molecular, or metallic.',a:'1: ionic. 2: covalent network. 3: molecular. 4: metallic.'},
{q:'Explain why Solid 1 does not conduct electricity as a solid but does when molten or dissolved.',a:'In the solid, ions are fixed in lattice positions and cannot move. When melted or dissolved, the ions are free to move and carry charge.'},
{q:'Explain, at the particle level, why Solid 2 has a far higher melting point than Solid 3.',a:'Melting Solid 2 requires breaking strong covalent bonds throughout a 3-D network of atoms. Melting Solid 3 only overcomes weak intermolecular forces between separate molecules, so less energy is needed.'},
{q:'Explain why Solid 1 shatters but Solid 4 flattens when struck.',a:'In Solid 1 a displaced layer puts ions of like charge adjacent, so repulsion cleaves the crystal (brittle). In Solid 4 the delocalized electron sea keeps the metal cations bonded even as layers slide, so it is malleable.'}]},
{title:'A mixture of noble gases',topics:'3.4, 3.5, 3.6',stem:'<p>A rigid 1.50 L container holds 0.0500 mol of Ne and 0.0250 mol of Ar at 300. K. Assume ideal behavior unless told otherwise. R = 0.08206 L·atm·mol⁻¹·K⁻¹.</p>',
parts:[
{q:'Calculate the total pressure in the container, in atm.',a:'n<sub>total</sub> = 0.0750 mol. P = nRT/V = (0.0750)(0.08206)(300.)/(1.50) = 1.23 atm.'},
{q:'Calculate the partial pressure of Ne.',a:'X(Ne) = 0.0500/0.0750 = 0.667. P(Ne) = 0.667 × 1.23 atm = 0.821 atm.'},
{q:'Compare the average kinetic energy and the average speed of Ne atoms with Ar atoms in this container.',a:'Same temperature → the same average kinetic energy. Ne is lighter (20.2 vs 39.9 g/mol), so since KE = ½mv<sup>2</sup>, Ne atoms have a higher average speed (by about √(39.9/20.2) ≈ 1.4×).'},
{q:'The container is heated to 600. K. Calculate the new total pressure, and explain the change using KMT.',a:'Rigid container, same n: P ∝ T so P doubles to 2.46 atm. At higher T the average KE is higher, so the atoms hit the walls more often and with more force.'},
{q:'At extremely high pressure and low temperature, would the measured pressure of a real gas be exactly what PV = nRT predicts? Explain using particle behavior.',a:'No. At low T and high P particles are close together and slow: attractions between particles reduce the force of wall collisions (pressure lower than ideal), and at very high pressure the particles’ own volume becomes a significant part of the container (volume or pressure higher than ideal). The ideal model assumes neither.'}]},
{title:'Making and analyzing a salt solution',topics:'3.7, 3.8, 3.10',stem:'<p>A student dissolves 3.55 g of Na<sub>2</sub>SO<sub>4</sub> (molar mass 142.04 g/mol) in water and dilutes to exactly 250.0 mL in a volumetric flask.</p>',
parts:[
{q:'Calculate the molarity of the Na<sub>2</sub>SO<sub>4</sub> solution.',a:'n = 3.55/142.04 = 0.0250 mol. M = 0.0250 mol ÷ 0.2500 L = 0.100 M.'},
{q:'What is [Na<sup>+</sup>] in the solution?',a:'Each formula unit gives 2 Na<sup>+</sup>: [Na<sup>+</sup>] = 0.200 M.'},
{q:'The student takes 10.0 mL of this solution and dilutes it to 100.0 mL. Calculate the new Na<sub>2</sub>SO<sub>4</sub> concentration.',a:'M<sub>2</sub> = (0.100)(10.0)/(100.0) = 0.0100 M.'},
{q:'Describe the particulate-level picture of the solution, including the interactions between particles and how the diagram would change after the dilution in part (c).',a:'Separate Na<sup>+</sup> and SO<sub>4</sub><sup>2−</sup> ions in a 2 : 1 ratio, each surrounded by water molecules: the O (δ−) ends point toward Na<sup>+</sup> and the H (δ+) ends point toward SO<sub>4</sub><sup>2−</sup> (ion–dipole attractions), with water molecules also hydrogen-bonded to each other. After the 10-fold dilution, the diagram shows one-tenth as many ions per same volume (the same particles spread through ten times as much water).'},
{q:'Explain why Na<sub>2</sub>SO<sub>4</sub> dissolves in water but not in hexane.',a:'Water is polar and forms strong ion–dipole attractions with Na<sup>+</sup> and SO<sub>4</sub><sup>2−</sup>, which compensate for the energy needed to separate the ions. Hexane is nonpolar and can only offer weak London dispersion attractions to the ions, so the ionic lattice stays intact.'}]},
{title:'Spectrophotometric analysis of a dye',topics:'3.11, 3.12, 3.13',stem:'<p>A student studies a red dye. The dye absorbs most strongly at 500. nm. Standard solutions are measured in a 1.00 cm cuvette:</p><table><tr><th>[Dye] (M)</th><th>1.0 × 10⁻⁵</th><th>2.0 × 10⁻⁵</th><th>4.0 × 10⁻⁵</th><th>6.0 × 10⁻⁵</th></tr><tr><td>Absorbance</td><td>0.12</td><td>0.24</td><td>0.48</td><td>0.72</td></tr></table><p>An unknown dye sample has A = 0.36 under identical conditions. (h = 6.626 × 10⁻³⁴ J·s, c = 2.998 × 10⁸ m/s)</p>',
parts:[
{q:'Why should the spectrophotometer be set to 500. nm?',a:'It is the wavelength of maximum absorbance (λ<sub>max</sub>) for the dye, which gives the greatest sensitivity: the largest change in absorbance for a given change in concentration.'},
{q:'Determine the molar absorptivity ε of the dye, with units.',a:'ε = A/(bc) = 0.12/(1.00 cm × 1.0 × 10⁻⁵ M) = 1.2 × 10⁴ L·mol⁻¹·cm⁻¹ (each standard gives the same value).'},
{q:'Determine the concentration of the unknown.',a:'c = A/(εb) = 0.36/(1.2 × 10⁴ × 1.00) = 3.0 × 10⁻⁵ M.'},
{q:'Calculate the energy of one photon of 500. nm light.',a:'E = hc/λ = (6.626 × 10⁻³⁴)(2.998 × 10⁸)/(5.00 × 10⁻⁷) = 3.97 × 10⁻¹⁹ J.'},
{q:'The dye’s absorption at 500 nm corresponds to which type of transition? Would infrared light of longer wavelength cause the same type of transition? Explain.',a:'Visible light causes electronic transitions. Infrared photons have lower energy and only match gaps between vibrational levels, so they cannot cause the electronic transition.'},
{q:'A fingerprint is left on the cuvette when measuring the unknown. How does this affect the calculated concentration?',a:'The smudge scatters or absorbs some light, so the measured absorbance is higher than the dye alone would give; the calculated concentration is too high (overestimated).'}]}
];
