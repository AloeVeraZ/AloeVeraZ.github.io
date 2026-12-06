"""Tessellate a Fusion STEP assembly with cadquery-ocp-novtk 8.

For the web assets, run gltfpack 1.3 on this intermediate GLB with
-kn -cc -ce ext -se 0.001 -si 0.60 (0.68 for the standalone swerve).
Keeping named nodes preserves component selection and assembly placement.
"""
import argparse

from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.collections import IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString, Sequence_TDF_Label
from OCP.IFSelect import IFSelect_RetDone
from OCP.Message import Message_ProgressRange
from OCP.RWGltf import RWGltf_CafWriter
from OCP.RWMesh import RWMesh_NameFormat_ProductOrInstance
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_AsciiString, TCollection_ExtendedString
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFDoc import XCAFDoc_DocumentTool


def convert(source, target, deflection=0.18, angle=0.42):
    document = TDocStd_Document(TCollection_ExtendedString("XCAF"))
    reader = STEPCAFControl_Reader()
    reader.SetColorMode(True)
    reader.SetNameMode(True)
    if reader.ReadFile(source) != IFSelect_RetDone or not reader.Transfer(document):
        raise ValueError(f"Could not import {source}")

    shapes = XCAFDoc_DocumentTool.ShapeTool_s(document.Main())
    roots = Sequence_TDF_Label()
    shapes.GetFreeShapes(roots)
    for i in range(1, roots.Length() + 1):
        shape = shapes.GetShape_s(roots.Value(i))
        BRepMesh_IncrementalMesh(shape, deflection, False, angle, True)

    writer = RWGltf_CafWriter(TCollection_AsciiString(target), True)
    writer.SetMergeFaces(True)
    writer.SetNodeNameFormat(RWMesh_NameFormat_ProductOrInstance)
    metadata = IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString()
    if not writer.Perform(document, metadata, Message_ProgressRange()):
        raise ValueError(f"Could not export {target}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source")
    parser.add_argument("target")
    # Chord error in the STEP's millimetres and the largest angle a curve's facet may turn through
    # (radians). The defaults are the first import's; 0.02 and 0.1 keep curved metal round up close.
    parser.add_argument("--deflection", type=float, default=0.18)
    parser.add_argument("--angle", type=float, default=0.42)
    args = parser.parse_args()
    convert(args.source, args.target, args.deflection, args.angle)
