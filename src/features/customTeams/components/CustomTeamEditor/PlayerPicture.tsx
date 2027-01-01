import * as React from "react";

import { FacePicture } from "./controlStyles";
import { facePosition } from "./faceCatalog";
import { usePlayerPhoto } from "./playerPhotos";

type Props = {
  /** Team and player id, as in the 3D picture. */
  person: string;
  face: string;
  className?: string;
};

/**
 * A player's head, with their own hair, beard and cap. Until that is drawn, and where 3D can't draw
 * it, it is the plain picture of the face they have.
 */
const PlayerPicture: React.FunctionComponent<Props> = ({ person, face, className }) => {
  const photo = usePlayerPhoto(person);
  const isComing = photo === "coming";
  return (
    <FacePicture
      className={className}
      $at={facePosition(face)}
      $photo={isComing ? undefined : (photo ?? undefined)}
      data-photo={isComing ? "coming" : photo ? "own" : "plain"}
    />
  );
};

export default PlayerPicture;
