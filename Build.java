import java.nio.file.*;
import java.net.URI;
import java.util.*;
import java.util.zip.*;
import java.security.*;
import static java.nio.charset.StandardCharsets.*;
class Build {
 static byte[] sign(PrivateKey key,byte[] b)throws Exception{
  var s=Signature.getInstance("Ed25519");s.initSign(key);s.update(b);return s.sign();
 }
 public static void main(String[] args)throws Exception{
  var url=URI.create(args[0]);
  if(!"https".equals(url.getScheme())||url.getHost()==null||url.getUserInfo()!=null||!args[0].matches("https://[A-Za-z0-9.-]+/?"))throw new Exception("Use https://your-worker.example");
  String host="https://"+url.getHost();
  var files=new TreeMap<String,byte[]>();
  Path base=Path.of("client");
  var pair=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  String pub=Base64.getEncoder().encodeToString(pair.getPublic().getEncoded());
  String old=Files.readString(Path.of("source/dev/robicon/mode/ReleaseKey.java")).split("\"")[1];
  if(pub.length()!=old.length())throw new Exception();
  try(var paths=Files.walk(base)){
   for(var p:paths.filter(Files::isRegularFile).toList()){
    String name=base.relativize(p).toString().replace((char)92,'/');
    byte[] b=Files.readAllBytes(p);
    if(name.endsWith(".class"))b=new String(b,ISO_8859_1).replace(old,pub).getBytes(ISO_8859_1);
    files.put(name,b);
   }
  }
  files.put("streake.server",host.getBytes(US_ASCII));
  files.put("streake.licenses.sig",sign(pair.getPrivate(),files.get("streake.licenses")));
  StringBuilder manifest=new StringBuilder();
  var md=MessageDigest.getInstance("SHA-256");
  files.forEach((k,v)->manifest.append(HexFormat.of().formatHex(md.digest(v))).append("  ").append(k).append("\n"));
  var data=manifest.toString().getBytes(UTF_8);
  files.put("streake.integrity",data);
  files.put("streake.integrity.sig",sign(pair.getPrivate(),data));
  String name="STREAKE-BETA-2.6.0-26.3.jar";
  try(var out=new ZipOutputStream(Files.newOutputStream(Path.of(name)))){
   for(var entry:files.entrySet()){out.putNextEntry(new ZipEntry(entry.getKey()));out.write(entry.getValue());out.closeEntry();}
  }
  Files.writeString(Path.of("docs/api.js"),"window.API='"+host+"'\n");
  System.out.println(name+" -> "+host);
 }
}
