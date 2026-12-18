# QCD Atlas

Open [QCD-Atlas.html](QCD-Atlas.html) in a browser. The file contains the plot, fonts, equations, model, and application code. You can copy it to a presentation computer and open it offline. Only the external papers in the field guide need a connection. WebGL 2 enables the 3D view. The SVG view works without it.

## Explore the atlas

- Start in **Overview**. Drag to orbit, right-drag to pan, and scroll to zoom. Click a surface to pin its coordinates. Double-click to reset the camera.
- Choose a variable and scale from each axis menu. Choosing a variable already on the plot swaps the axes. Hybrid x uses a logarithmic scale up to 0.1 and a linear scale above it. The PDF view has two independent coordinates.
- Whenever a coordinate is hidden, **Slice** fixes it to a value. **Projection** shows the union over its selected interval. Overlapping colors in a projection can come from different points. The EIC intersection uses a common physical point.
- Click an eye to toggle a layer. Hover or focus a row to reveal its isolation control. Click the layer name or an in-plot label for the formula, assumptions, and papers. Dimmed active layers have no visible geometry for the selected axes and slice.
- Open **Physics parameters** to adjust the LaMET window, saturation model, reference guides, and collision system. The download button exports the current plot and legend as a PNG.

## Scientific interpretation

The atlas illustrates reach under adjustable assumptions. The arrows show evolution directions. They do not integrate evolution kernels or provide numerical predictions. Teal denotes a matched LaMET input at the reference scales. Gold hatching denotes reach conditional on information such as distributions outside the finite x window, a rapidity kernel, or a Fourier tail. The dotted region is unconstrained by that route. Kinematically forbidden regions are blank.

The overview uses the schematic DIS identification of parton x with Bjorken x and of μ with Q. Its default PDF input is independent of transverse momentum. The blue band on the reference wall represents the DIS beam envelope. Switch to **TMD** for transverse dependence, where finite b coverage makes the k-space reconstruction conditional. **GPD** uses signed x and enforces the nucleon momentum-transfer bound. When x, ξ, and −t are all visible, four labeled transfer sections illustrate the changing bound.

The proton and gold beam configurations are examples. Gold changes the beam energy and the model saturation scale. The LaMET inputs still describe a nucleon. The field guide includes references and details of the approximations.

## Rebuild and verify

The development environment uses Node.js 24 and npm. The distributed HTML needs neither.

```sh
npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The build writes the standalone HTML at the repository root. The browser tests load that file from disk with networking disabled. Source modules separate the physical predicates and interval projections, coordinate definitions, scene geometry, renderer, controls, guide, and PNG export. Third-party notices are embedded in the generated HTML.
