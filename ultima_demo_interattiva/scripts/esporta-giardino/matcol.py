import bpy
def sock_val(s, depth=0):
    """colore medio (r,g,b) o valore scalare medio di un socket"""
    if s.is_linked and depth<30:
        n=s.links[0].from_node; out=s.links[0].from_socket
        t=n.type
        if t=='RGB': return tuple(n.outputs[0].default_value[:3])
        if t=='VALTORGB':
            c=n.color_ramp.evaluate(0.5); return tuple(c[:3])
        if t=='MIX':
            if n.data_type!='RGBA': return 0.5
            f=sock_val(n.inputs[0],depth+1); f=f if isinstance(f,float) else 0.5
            A=sock_val(n.inputs[6],depth+1); B=sock_val(n.inputs[7],depth+1)
            A=A if isinstance(A,tuple) else (A,)*3; B=B if isinstance(B,tuple) else (B,)*3
            if n.blend_type=='MULTIPLY': return tuple(a*(1-f)+a*b*f for a,b in zip(A,B))
            return tuple(a*(1-f)+b*f for a,b in zip(A,B))
        if t=='TEX_BRICK':
            if out.name=='Color':
                a=n.inputs['Color1'].default_value; b=n.inputs['Color2'].default_value
                return tuple((a[i]+b[i])/2 for i in range(3))
            return 0.5
        if t=='HUE_SAT': return sock_val(n.inputs['Color'],depth+1)
        if t=='BRIGHTCONTRAST': return sock_val(n.inputs['Color'],depth+1)
        if t=='TEX_NOISE': return (0.5,0.5,0.5) if out.name=='Color' else 0.5
        return 0.5
    v=s.default_value
    try: return tuple(v[:3])
    except TypeError: return float(v)
def mat_color(m):
    if not (m.use_nodes and m.node_tree): return tuple(m.diffuse_color[:3])
    b=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not b: return (0.5,0.5,0.5)
    v=sock_val(b.inputs['Base Color'])
    return v if isinstance(v,tuple) else (v,)*3
if __name__=='__main__':
    for m in bpy.data.materials:
        c=mat_color(m); b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        print(f"{m.name:22s} lin=({c[0]:.2f},{c[1]:.2f},{c[2]:.2f}) rough={b.inputs['Roughness'].default_value:.2f} metal={b.inputs['Metallic'].default_value:.2f} emit={tuple(round(x,2) for x in b.inputs['Emission Color'].default_value[:3])} {b.inputs['Emission Strength'].default_value:.2f} alpha={b.inputs['Alpha'].default_value:.2f}")
