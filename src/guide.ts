export type Guide = {
  title: string
  eyebrow: string
  summary: string
  formula: string
  detail: string
  sources: { title: string; url: string }[]
}

const paper = (title: string, id: string) => ({ title, url: 'https://arxiv.org/abs/' + id })
const lamet = paper('Ji et al. · Large-momentum effective theory', '2004.03543')
const pdfRange = paper('Su et al. · Longitudinal momentum in LaMET', '2209.01236')
const gpdEvolution = paper('Bertone et al. · GPD evolution', '2206.01412')
const tmd = paper('Gao et al. · Proton TMDs on the lattice', '2612.11254')
const smallB = paper('Echevarria et al. · TMD matching at NNLO', '1604.07869')
const eic = paper('Abdul Khalek et al. · EIC Yellow Report', '2103.05419')
const rapidity = paper('Xiao, Yuan & Zhou · TMDs at small x', '1703.06163')
const dipoles = paper('Rummukainen & Weigert · JIMWLK and BK', 'hep-ph/0309306')
const tex = String.raw

export const guides: Record<string, Guide> = {
  overview: {
    title: 'Reading the atlas',
    eyebrow: 'Kinematics',
    summary:
      'The overview places experimental kinematics and parton distributions on a common set of axes.',
    formula: tex`x \simeq x_B,\qquad \mu \simeq Q`,
    detail:
      'Bjorken x and Q² describe the scattering. The parton fraction x enters a convolution, and μ is a scale we choose. Their alignment here is a leading-order DIS guide. In the overview, the PDF window spans the k⊥ direction for orientation only. Use the TMD view to inspect transverse-momentum reach. A slice fixes hidden coordinates. A projection combines all selected slices, so regions can overlap.',
    sources: [eic, lamet],
  },
  direct: {
    title: 'LaMET input',
    eyebrow: 'Lattice QCD',
    summary:
      'LaMET starts with an equal-time correlation in a fast-moving hadron. Perturbative matching relates it to a light-cone distribution at a reference scale.',
    formula: tex`\widetilde f(P_z)\simeq C_{\rm match}\otimes f(\mu_0)`,
    detail:
      'The colored window represents a plausible input range after matching. Its limits depend on the hadron boost, lattice spacing, statistical precision and observable. It does not certify a measured value at every point.',
    sources: [lamet, pdfRange],
  },
  conditional: {
    title: 'Conditional reach',
    eyebrow: 'Evolution and matching',
    summary:
      'An evolution equation transports information between scales. The result depends on all the inputs required by its kernel.',
    formula: tex`f(\mu)=U(\mu,\mu_0)\otimes f(\mu_0)`,
    detail:
      'For a PDF, evolution can sample x values beyond the lattice window. TMD evolution may need a nonperturbative Collins–Soper kernel. Small-x evolution requires an initial target distribution. The paths illustrate these dependencies without solving the equations.',
    sources: [paper('Bertone et al. · APFEL evolution', '1310.1394'), rapidity],
  },
  unknown: {
    title: 'Unconstrained region',
    eyebrow: 'Limits of the map',
    summary:
      'The selected lattice inputs and theory connections leave this part of the physical domain undetermined.',
    formula: tex`\mathcal D_{\rm phys}\setminus(\mathcal D_{\rm input}\cup\mathcal D_{\rm reach})`,
    detail:
      'Experiments, global fits or other calculations may already constrain these points. Changing the assumptions can change this boundary. Kinematically forbidden points lie outside the physical domain and are left blank.',
    sources: [lamet, eic],
  },
  pdf: {
    title: 'Collinear PDFs',
    eyebrow: 'LaMET input',
    summary:
      'A parton distribution describes the longitudinal momentum fraction x at resolution scale μ. The default example uses 0.2 < x < 0.8 at μ = 2 GeV.',
    formula: tex`xP_z,\ (1-x)P_z\gg\Lambda_{\rm QCD}`,
    detail:
      'At fixed hadron momentum, the active parton becomes soft near x = 0 and the spectators become soft near x = 1. Both limits can amplify power corrections. The adjustable window illustrates this loss of precision.',
    sources: [pdfRange, paper('Ji et al. · LaMET and finite momentum', '2008.03886')],
  },
  gpd: {
    title: 'Generalized PDFs',
    eyebrow: 'LaMET input',
    summary:
      'Skewness ξ measures longitudinal momentum transfer. The invariant transfer t restricts which values of ξ a nucleon of mass M can reach.',
    formula: tex`-t\geq\frac{4M^2\xi^2}{1-\xi^2}`,
    detail:
      'The example excludes the endpoints and the corner where both |x| and ξ are small. Near x = ±ξ, one parton becomes soft. The warning band keeps that region visible while flagging potentially large finite-momentum corrections.',
    sources: [paper('Holligan et al. · LaMET at nonzero skewness', '2501.19225'), gpdEvolution],
  },
  tmd: {
    title: 'Transverse momentum',
    eyebrow: 'LaMET input',
    summary:
      'Lattice calculations probe transverse separations bₜ. A Fourier transform combines information from many separations to reconstruct a distribution in k⊥.',
    formula: tex`F(k_\perp)=\int_0^\infty\!\frac{b_T\,db_T}{2\pi}\,J_0(k_\perp b_T)\,\tilde F(b_T)`,
    detail:
      'This radial transform applies to an azimuthally symmetric TMD. Short distances can use the PDF expansion. The long-distance tail needs data or a model. Each k⊥ samples the full bₜ range, so switching axes changes the interpretation of the coverage.',
    sources: [tmd, smallB],
  },
  dglap: {
    title: 'DGLAP evolution',
    eyebrow: 'Scale evolution',
    summary:
      'Parton splittings change a collinear PDF as the factorization scale μ varies in the perturbative regime.',
    formula: tex`\frac{\partial f_i}{\partial\ln\mu^2}=\sum_j P_{ij}\otimes f_j`,
    detail:
      'The splitting kernels sample parent fractions from x to 1. Even a point inside the lattice window can depend on missing large-x inputs. In a GPD, the outer regions |x| > ξ follow generalized DGLAP evolution.',
    sources: [
      {
        title: 'Altarelli & Parisi · Parton evolution',
        url: 'https://doi.org/10.1016/0550-3213(77)90384-4',
      },
      gpdEvolution,
    ],
  },
  erbl: {
    title: 'ERBL region',
    eyebrow: 'GPD scale evolution',
    summary:
      'Between the crossover lines, the two longitudinal fractions x + ξ and x − ξ have opposite signs. A quark GPD then describes emission or absorption of a quark–antiquark pair.',
    formula: tex`|x|<\xi,\qquad \partial_{\ln\mu^2}H=V_\xi\otimes H`,
    detail:
      'At fixed ξ and t, the central region receives contributions from the outer DGLAP regions as μ changes. The two regions must be evolved consistently. In the forward limit ξ → 0 the central interval shrinks away.',
    sources: [gpdEvolution],
  },
  smallx: {
    title: 'Small x',
    eyebrow: 'High-energy QCD',
    summary:
      'At smaller momentum fractions, the available interval for gluon emission grows. Rapidity Y counts this interval from a chosen starting fraction x₀.',
    formula: tex`Y=\ln\frac{x_0}{x},\qquad x\leq x_0`,
    detail:
      'BFKL describes dilute evolution. BK and JIMWLK include nonlinear effects as the density increases. Their starting conditions depend on the target. This rapidity variable differs from the TMD evolution scale √ζ.',
    sources: [rapidity, dipoles],
  },
  bfkl: {
    title: 'BFKL evolution',
    eyebrow: 'Dilute small x',
    summary:
      'BFKL sums high-energy logarithms in the weak-scattering regime. Following increasing rapidity Y moves toward smaller x.',
    formula: tex`\partial_Y\mathcal F=K_{\rm BFKL}\otimes\mathcal F`,
    detail:
      'The linear kernel mixes transverse momenta. Near the saturation scale, multiple scattering can become important and linear growth loses accuracy. A prediction also needs an initial distribution or impact factors.',
    sources: [
      paper('Fadin & Lipatov · The BFKL kernel', 'hep-ph/9802290'),
      paper('Iancu & Triantafyllopoulos · The dilute limit', '1112.1104'),
    ],
  },
  bk: {
    title: 'BK evolution',
    eyebrow: 'Nonlinear small x',
    summary:
      'The Balitsky–Kovchegov equation evolves the scattering amplitude N of a color dipole. Its nonlinear term slows the growth of the amplitude as the target becomes dense.',
    formula: tex`\partial_Y N_{01}=\int d^2z\,K_{01z}\,(\Delta N-N_{0z}N_{z1})`,
    detail:
      'For a splitting at z, ΔN is the sum of the two daughter amplitudes minus the parent amplitude. BK factorizes a two-dipole correlator to close the equation. A target-specific initial amplitude fixes the starting point.',
    sources: [
      paper('Balitsky · High-energy operator evolution', 'hep-ph/9509348'),
      paper('Kovchegov · Multiple scattering at small x', 'hep-ph/9901281'),
    ],
  },
  jimwlk: {
    title: 'JIMWLK evolution',
    eyebrow: 'Nonlinear small x',
    summary:
      'JIMWLK evolves a probability distribution over the target’s color fields. Wilson lines U encode how fast partons scatter from those fields.',
    formula: tex`\partial_Y W_Y[U]=\mathcal L_{\rm JIMWLK} W_Y[U]`,
    detail:
      'The evolution generator couples dipoles to higher Wilson-line correlators. BK simplifies this hierarchy by approximating correlations between dipoles. Both approaches need an initial state at the starting rapidity.',
    sources: [
      paper('Jalilian-Marian et al. · High-density evolution', 'hep-ph/9706377'),
      paper('Ferreiro et al. · Color glass evolution', 'hep-ph/0109115'),
    ],
  },
  cs: {
    title: 'Collins–Soper + RG',
    eyebrow: 'TMD scale evolution',
    summary:
      'A TMD depends on two scales. The Collins–Soper kernel K controls changes in √ζ, while the anomalous dimension γ controls changes in μ.',
    formula: tex`\begin{aligned}\partial_{\ln\sqrt{\zeta}}\ln\tilde F&=K(b_T,\mu)\\ \partial_{\ln\mu}\ln\tilde F&=\gamma_F(\mu,\zeta)\end{aligned}`,
    detail:
      'Both equations act at fixed x and bₜ. At large transverse separation, K needs nonperturbative input from lattice QCD or phenomenology. Varying √ζ is distinct from moving toward smaller x.',
    sources: [
      paper('Collins · TMD evolution', '1307.2920'),
      paper('Ebert, Stewart & Zhao · The lattice CS kernel', '1811.00026'),
    ],
  },
  ope: {
    title: 'Small-bₜ matching',
    eyebrow: 'Short-distance factorization',
    summary:
      'At short transverse separation, a perturbative coefficient connects the unpolarized TMD to collinear PDFs through an operator product expansion.',
    formula: tex`\tilde F_i=\sum_j C_{ij}\otimes f_j+\mathcal O(b_T^2\Lambda_{\rm QCD}^2)`,
    detail:
      'The inverse separation must be large compared with the QCD scale. The convolution samples a range of parton fractions and can involve several flavors. At large bₜ the neglected power corrections grow.',
    sources: [smallB, tmd],
  },
  eic: {
    title: 'EIC kinematics',
    eyebrow: 'Deep inelastic scattering',
    summary:
      'The beam energy and inelasticity y determine the accessible band in Bjorken x and photon virtuality Q² at the Electron–Ion Collider.',
    formula: tex`Q^2\simeq x_B\,y\,s`,
    detail:
      'For gold, the energy is quoted per nucleon. The band illustrates beam kinematics with the selected y cuts. Detector acceptance, luminosity and process-specific cuts can reduce it. The LaMET reference describes a nucleon even when the collision target is gold.',
    sources: [eic],
  },
  saturation: {
    title: 'Gluon saturation',
    eyebrow: 'Small-x model',
    summary:
      'The saturation momentum Qₛ marks a gradual onset of nonlinear scattering. It generally increases toward smaller x and for heavier targets.',
    formula: tex`Q_{s,A}^2=A^{1/3}Q_0^2\left(\frac{x_s}{x}\right)^\lambda`,
    detail:
      'The atlas uses a GBW-type proton model with an illustrative nuclear enhancement. Compare Q² with Qₛ² for DIS, or k⊥² with Qₛ² for a transverse momentum probe. These criteria describe different projections of the same scale estimate.',
    sources: [
      paper('Golec-Biernat & Wüsthoff · DIS saturation', 'hep-ph/9807513'),
      paper('Gonçalves & Pires · Nuclear enhancement', '1503.00647'),
    ],
  },
}
